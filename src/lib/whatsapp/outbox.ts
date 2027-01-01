import "server-only";
import { watchDispatch } from "@/lib/agent/watch";
import type { Config } from "./config";
import { deliverWhatsAppMessage } from "./delivery";
import { proposalHint } from "./initiative";
import { authority, type Backend, type Job, type Outcome } from "./job";
import { fillBriefing } from "./outbox-briefing";
import { checkContent, checkFeatures, checkPlan, checkRecipient, fillStatus, outbound } from "./outbox-checks";
import { watchesEnabled } from "./reminders";

export async function processOutbox(client: Backend, config: Config, job: Job, payload: unknown): Promise<Outcome> {
  const output = outbound.parse(payload);
  const recipient=output.private ? await authority(client,job) : undefined;
  const blocked = await checkRecipient(client, config, job, output, recipient) ??
    await fillStatus(client, job, output, recipient) ??
    checkPlan(job, output) ??
    await fillBriefing(client, config, job, output) ??
    await checkFeatures(client, job, output, recipient) ??
    await checkContent(client, config, job, output);
  if (blocked) return { drop: blocked };
  let reminderDue = 0;
  if (output.reminder) {
    const deadline = await client.rpc("wa_reminder_deadline", { job: job.id, claim: job.lease });
    if (deadline.error) throw Error("Reminder check failed");
    reminderDue = Date.parse(deadline.data ?? "");
    if (!(reminderDue > Date.now())) return { drop: "deadline" };
  }
  if (output.watch && output.briefing && !watchDispatch(new Date())) return { drop: "deadline" };
  if (output.proposedSlot && output.buttons && recipient && job.binding && watchesEnabled(job.binding,output.to)) {
    const hint=await proposalHint(client,config,{...job,binding:job.binding},recipient,output.to,output.proposedSlot);
    if (output.expires && Date.parse(output.expires)<=Date.now()) return { drop: "expired" };
    if (hint && output.text.length+hint.length+2<=1024) {
      output.text=hint+"\n\n"+output.text;
      console.info("whatsapp.proposal_hint",{outcome:"included"});
    }
  }
  if (output.expires && Date.parse(output.expires) <= Date.now()) return { drop: "expired" };
  const delivery = await deliverWhatsAppMessage(config, output.to, output, job.attempts);
  if (!delivery.ok) {
    if (delivery.uncertain) return { drop: "delivery_unknown" };
    if (delivery.outsideWindow) return { drop: "outside_window" };
    return { finish: "retry" };
  }
  return { finish: "sent", content: delivery.sentDigest, fileWork: output.fileWork,
    reminderDue: output.reminder && !output.buttons && !output.expires ? reminderDue : undefined };
}
