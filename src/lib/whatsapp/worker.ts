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
    await finish("dead");
    console.info("whatsapp.reply_dropped", { reason: result.drop, phase: job.phase });
    return;
  }
  if (result.finish === "retry") return finish("retry");
  await finish(result.finish, result.content);
  // A delayed confirmation can land inside the dispatch window. The clock is
  // read after the checkpoint, because the write itself can take that long.
  return result.reminderDue !== undefined && result.reminderDue <= Date.now() + 30000 ? "wake" as const : undefined;
}

export async function drainWhatsApp(client: Backend, remindersOnly = false) {
  const config = whatsappConfig();
  if (!config) return;
  for (let i = 0; i < 12; i++) {
    let job: Job | undefined;
    try {
      const { data, error } = await client.rpc(remindersOnly ? "wa_claim_reminder" : "wa_claim_job", {});
      if (error) throw Error("Claim failed");
      if (!data) {
        // Completing a staged turn can unblock a follow-up that already arrived.
        if (!remindersOnly && await runLearning(client, config)) continue;
        return;
      }
      job = jobSchema.parse(data);
      const start = Date.now();
      const result = await processJob(client, config, job);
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
}
