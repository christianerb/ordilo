import "server-only";
import { z } from "zod";
import { scopesSchema } from "@ordilo/action-contract";
import type { createClient } from "@/lib/supabase/admin";

export type Backend = ReturnType<typeof createClient>;
export const jobSchema = z.object({
  queued_at: z.string().nullish(),
  research_parent: z.number().positive().nullish(), attempts: z.number().int().positive().optional(), proposal_id: z.uuid().nullish(), id: z.number(), event_key: z.string(), subject: z.string(), binding: z.uuid().nullable(),
  received_at: z.string(), payload: z.string(), phase: z.enum(["inbox", "outbox"]), lease: z.uuid(),
});
export type Job = z.infer<typeof jobSchema>;
export type LinkedJob = Job & { binding: string };
const access = z.object({ actor: z.uuid(), family: z.uuid(), scopes: scopesSchema });
export type Access = z.infer<typeof access>;

export type DropReason =
  | "delivery_unknown" | "outside_window" | "personal_revision" | "family_revision" | "family_graph" | "plan_guard" | "consent"
  | "recipient" | "authorization" | "expired" | "file_access" | "archive" | "deadline"
  | "watch_disabled" | "briefing" | "quiet" | "research_disabled" | "calendar_disabled" | "pilot_disabled";
// What a phase decided. Only the worker writes it to the queue. Nothing means
// that a split, a saved card or a memory edit already closed the job.
export type Outcome =
  | { drop: DropReason }
  | { finish: "outbox" | "sent"; content: string; fileWork?: "process" | "release"; reminderDue?: number }
  | { finish: "retry" };

export async function authority(client: Backend, job: Job) {
  const { data, error } = await client.rpc("wa_authority", { job: job.id, claim: job.lease });
  if (error) throw new Error("Access check failed");
  return access.safeParse(data).data;
}
