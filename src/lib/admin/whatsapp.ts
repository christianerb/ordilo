import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/admin";
import { getVerifiedAdmin } from "./access";

// Count only. Never fetch message bodies, digests, phone numbers or transcripts.
export async function whatsappHealth() {
  if (!await getVerifiedAdmin()) return null;
  const client = createClient();
  const now = Date.now();
  const since = new Date(now - 86400000).toISOString();
  const jobs = () => client.from("wa_jobs").select("id", { count: "exact", head: true }).gte("received_at", since);
  const open = () => jobs().in("phase", ["inbox", "outbox"]);
  const counts = await Promise.all([
    jobs().eq("phase", "sent"),
    open(),
    open().lt("available_at", new Date(now - 300000).toISOString()),
    jobs().eq("phase", "dead"),
    jobs().not("file_ref", "is", null),
    client.from("api_usage").select("id", { count: "exact", head: true })
      .eq("operation", "whatsapp_voice").gte("occurred_at", since),
  ]).catch(() => null);
  if (!counts || counts.some(r => r.error || r.count === null)) return null;
  const [sent, waiting, overdue, dead, files, voice] = counts.map(r => r.count ?? 0);
  return { sent, waiting, overdue, dead, files, voice };
}

const millis = z.number().nonnegative().nullable();
const counts = z.number().int().nonnegative();
const metrics = z.strictObject({
  samples: counts, median: millis, p95: millis, dispatch: millis,
  voice: counts, fast: counts, download: millis, transcription: millis,
});

export async function whatsappTimings() {
  if (!await getVerifiedAdmin()) return null;
  try {
    const { data, error } = await createClient().rpc("wa_health_metrics", {});
    return error ? null : metrics.safeParse(data).data ?? null;
  } catch { return null; }
}

const voiceLatency = z.strictObject({
  samples: counts, median: millis, p95: millis, preparation: millis, dispatch: millis,
});

export async function voiceTimings() {
  if (!await getVerifiedAdmin()) return null;
  try {
    const { data, error } = await createClient().rpc("wa_voice_latency", {});
    return error ? null : voiceLatency.safeParse(data).data ?? null;
  } catch { return null; }
}
