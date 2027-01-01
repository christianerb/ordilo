import { deliverPushNotifications } from "@/lib/push";
import { after } from "next/server";
import { createClient as createAdminClient } from "@/lib/supabase/admin";
import { runPendingJobs } from "@/lib/jobs";
import { requireScheduledWorkerAuth } from "@/lib/scheduler-auth";
import { jobsRunRequestSchema } from "@/lib/schemas/jobs";
import { deliverInboundEmailNotifications } from "@/lib/inbound-email-notifications";
import { backfillNodeLabelEmbeddings } from "@/lib/pipeline/label-embedding-backfill";

/**
 * POST /api/jobs/run — the pipeline job worker.
 *
 * Claims due jobs from `processing_jobs` (FOR UPDATE SKIP LOCKED via the
 * `claim_processing_jobs` RPC) and executes them: OCR, analyze, reindex.
 * Safe to invoke concurrently and on a tight schedule — an invocation with
 * no due jobs is a cheap no-op.
 *
 * Invocation: schedule this endpoint via Vercel Cron (vercel.json),
 * pg_cron + pg_net, or any external scheduler. Example Vercel Cron entry:
 *
 *   { "crons": [{ "path": "/api/jobs/run", "schedule": "* * * * *" }] }
 *
 * Auth: requires the JOBS_RUNNER_SECRET env var as a Bearer token
 * (`Authorization: Bearer <secret>`). Vercel Cron sends this automatically
 * when CRON_SECRET is set; we accept either env name. Without a configured
 * secret the endpoint is disabled (503) — never open.
 *
 * Body (optional): { "limit": number } — max jobs to process (1–20,
 * default 5).
 */
export async function POST(request: Request): Promise<Response> {
  // 1. Authenticate the scheduler ------------------------------------------
  const authError = await requireScheduledWorkerAuth(request);
  if (authError) return authError;

  // 2. Parse optional limit ---------------------------------------------------
  // The body is optional: a missing, malformed, or invalid body must never
  // break the scheduler — fall back to the default limit instead.
  let raw: unknown = {};
  try {
    raw = await request.json();
  } catch {
    // No/invalid body → default limit.
  }
  const parsed = jobsRunRequestSchema.safeParse(raw);
  const parsedLimit = parsed.success ? parsed.data.limit : undefined;
  const limit =
    parsedLimit !== undefined
      ? Math.max(1, Math.min(20, Math.floor(parsedLimit)))
      : 5;

  // 3. Run jobs ---------------------------------------------------------------
  try {
    const adminClient = createAdminClient();
    const summary = await runPendingJobs(adminClient, limit);
    after(async () => {
      const { cleanUploads } = await import("@/lib/whatsapp/upload-cleanup");
      await cleanUploads(adminClient).catch(() => undefined);
    });
    if (process.env.WHATSAPP_PHONE_NUMBER_ID) {
      after(async () => {
        const { releaseWhatsAppFiles } = await import("@/lib/whatsapp/worker");
        await releaseWhatsAppFiles(adminClient).catch(() => undefined);
      });
    }
    after(async () => {
      await deliverPushNotifications(adminClient);
      await deliverInboundEmailNotifications(
        process.env.APP_BASE_URL ?? new URL(request.url).origin,
      );
      // Knowledge-graph nodes without a label vector are invisible to the
      // semantic graph match. Best-effort: the next run retries.
      try {
        await backfillNodeLabelEmbeddings(adminClient);
      } catch {
        // OpenAI unavailable — nothing to undo.
      }
    });
    return Response.json(summary, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Job-Ausführung fehlgeschlagen.";
    return Response.json(
      { error: message, code: "JOBS_RUN_FAILED" },
      { status: 500 },
    );
  }
}

/**
 * GET /api/jobs/run — Vercel Cron invokes scheduled paths with GET (and
 * no body), so GET runs the worker with the default limit. Same auth as
 * POST; the endpoint is idempotent, so an authed probe merely claims due
 * jobs early. vercel.json schedules this daily as a sweeper for stranded
 * jobs — the primary drain happens in-band right after each upload (see
 * the upload route). On a Pro plan, tighten the cron to every minute.
 */
export async function GET(request: Request): Promise<Response> {
  return POST(request);
}
