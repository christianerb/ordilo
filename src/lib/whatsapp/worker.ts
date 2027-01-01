import "server-only";
import { open, whatsappConfig, type Config } from "./config";
import { jobSchema, type Backend, type Job, type Outcome } from "./job";
import { processInbox } from "./inbox";
import { runLearning } from "./learning";
import { processOutbox } from "./outbox";

export { deliverWhatsAppMessage } from "./delivery";
export { shouldStageLearning } from "./inbox";

async function processJob(client: Backend, config: Config, job: Job) {
  async function finish(outcome: string, content?: string) {
    const { data, error } = await client.rpc("wa_finish", { job: job.id, claim: job.lease, outcome, content });
    if (error || data !== true) throw new Error("Checkpoint failed");
  }
  // A transient failure after delivery can hide a committed write. Retry
  // only the terminal checkpoint with the same lease, never the Meta POST.
  async function terminal(outcome: "sent" | "dead", content?: string) {
    let result;
    try {
      result = await client.rpc("wa_finish", { job: job.id, claim: job.lease, outcome, content });
    } catch {
      return finish(outcome, content);
    }
    if (result.error) return finish(outcome, content);
    if (result.data !== true) throw Error("Lost delivery lease");
  }
  let result: Outcome | undefined;
  try {
    const payload = open(config, job.phase + ":" + job.event_key, job.payload);
    result = await (job.phase === "inbox" ? processInbox : processOutbox)(client, config, job, payload);
  } catch {
    console.warn("whatsapp.queue_failed", { stage: "process", phase: job.phase, attempt: job.attempts });
    result = { finish: "retry" };
  }
  // Outside the try block. A refused checkpoint after a send must never
  // requeue the job, or the family would get the same message twice.
  if (!result) return;
  if ("drop" in result) {
    if (result.drop === "delivery_unknown" || result.drop === "outside_window") await terminal("dead");
    else await finish("dead");
    console.info("whatsapp.reply_dropped", { reason: result.drop, phase: job.phase });
    return;
  }
  if (result.finish === "retry") return finish("retry");
  if (result.finish === "outbox") return finish("outbox", result.content);
  await terminal("sent", result.content);
  if (result.fileWork) return result.fileWork;
  // A delayed confirmation can land inside the dispatch window. The clock is
  // read after the checkpoint, because the write itself can take that long.
  return result.reminderDue !== undefined && result.reminderDue <= Date.now() + 30000 ? "wake" as const : undefined;
}

export async function drainWhatsApp(client: Backend, remindersOnly = false) {
  const config = whatsappConfig();
  if (!config) return false;
  let uploaded = false;
  for (let i = 0; i < 12; i++) {
    let job: Job | undefined;
    try {
      const { data, error } = await client.rpc(remindersOnly ? "wa_claim_reminder" : "wa_claim_job", {});
      if (error) throw Error("Claim failed");
      if (!data) {
        // Completing a staged turn can unblock a follow-up that already arrived.
        if (!remindersOnly && await runLearning(client, config)) continue;
        return uploaded;
      }
      job = jobSchema.parse(data);
      const start = Date.now();
      const result = await processJob(client, config, job);
      if (result === "process") uploaded = true;
      // Analysis may have completed while the question acknowledgement
      // was in flight. SQL can only release it after the sent checkpoint.
      if (result === "release") await releaseReady(client);
      if (result === "wake" && !remindersOnly) {
        const released = await client.rpc("wa_release_reminders", {});
        if (released.error) throw Error("Reminder release failed");
        await drainWhatsApp(client, true);
      }
      console.info("whatsapp.job_processed", { phase: job.phase, attempt: job.attempts, ms: Date.now() - start });
    } catch {
      // The database lease handles recovery. Never log the payload or RPC error.
      console.warn("whatsapp.queue_failed", job
        ? { stage: "checkpoint", phase: job.phase, attempt: job.attempts }
        : { stage: "claim" });
      break;
    }
  }
  // Delivery has priority. Failed learning jobs never retry a response.
  if (!remindersOnly) await runLearning(client,config);
  return uploaded;
}

// Run only after a committed upload receipt, outside the webhook response.
// The ordinary scheduler owns retries and backlogs. The same row locks and
// unique event keys protect this fast path against a concurrent cron tick.
export async function processWhatsAppUploads(client: Backend) {
  try {
    const { runPendingJobs } = await import("@/lib/jobs");
    for (let pass = 0; pass < 2; pass++) {
      if (!(await runPendingJobs(client, 3)).claimed) break;
    }
  } catch {
    console.warn("whatsapp.document_worker_unavailable");
  }
  await releaseWhatsAppFiles(client);
}

async function releaseReady(client: Backend) {
  try {
    const { error } = await client.rpc("wa_release_files", {});
    if (error) throw Error("Release failed");
  } catch {
    // A scheduled retry can release the same keys. Keep draining other jobs.
    console.warn("whatsapp.document_release_unavailable");
  }
}

export async function releaseWhatsAppFiles(client: Backend) {
  await releaseReady(client);
  await drainWhatsApp(client);
}
