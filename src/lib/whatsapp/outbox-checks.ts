import "server-only";
import { z } from "zod";
import { calendarReadEnabled, calendarWriteFeatureEnabled, conversationalPilot, extendedPilot, learningFeatureEnabled, webSearchEnabled, whatsappPilot } from "@/lib/agent/capabilities";
import { getAiDataSharingStatus } from "@/lib/ai/consent";
import { digest, type Config } from "./config";
import { loadFamily } from "./family";
import { authority, type Access, type Backend, type DropReason, type Job } from "./job";
import { replySchema } from "./messages";
import { permissions } from "./permissions";
import { sourceStillLinked } from "./personal-sources";
import { placesAllowed } from "./places";
import { watchesEnabled } from "./reminders";
import { archiveAllowed } from "./selected-archive";
import { speechAllowed } from "./spoken";

export const outbound = replySchema.extend({ to: z.string() });
export type Outbound = z.infer<typeof outbound>;
type Check = Promise<DropReason | undefined>;

// A reply can wait in the queue while someone withdraws a grant, edits the
// family or disconnects the chat. Every check reads the state at sending time.
export async function checkRecipient(client: Backend, config: Config, job: Job, output: Outbound, recipient?: Access): Check {
  if (digest(config, "sender", output.to) !== job.subject) return "recipient";
  if (output.private && !recipient) return "authorization";
  if (Date.now() >= Date.parse(job.received_at) + 86400000 - 10000) return "expired";
  if (output.expires && Date.parse(output.expires) <= Date.now()) return "expired";
  if (output.placeLookup && (!output.private || !output.personalLookup || !output.expires ||
      !await placesAllowed(client, job, output.to))) return "authorization";
  if (output.sourceRead && (!output.private || !output.personalLookup || !output.expires ||
      !await sourceStillLinked(client, job, output.to, output.sourceRead))) return "authorization";
}

// Status lines are written now, never at the time of the question.
export async function fillStatus(client: Backend, job: Job, output: Outbound, recipient?: Access): Check {
  if (output.partnerNotice) {
    if (!job.binding || !recipient?.scopes.includes("tasks.read")) return "authorization";
    const consent = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
    if (consent.error) throw Error("Consent unavailable");
    if (!consent.data) return "consent";
    const { deliveryStatus, statusText } = await import("./partner");
    const { ticket, name } = output.partnerNotice;
    output.text += "\n" + await deliveryStatus(client, ticket, job.binding, name).catch(() => statusText(null, name));
  }
  if (output.permissionStatus) {
    const current = await authority(client, job);
    if (!job.binding || !current) return "authorization";
    const consent = (await getAiDataSharingStatus(current.actor, client)) === "granted";
    output.text = permissions(job.binding, output.to, current.scopes, consent);
  }
}

export function checkPlan(job: Job, output: Outbound): DropReason | undefined {
  if (output.learnedPlan && (!job.binding || !learningFeatureEnabled(job.binding) || !output.familyRevision || (!output.memoryRevision && !output.familyMemoryRevision) || !output.expires || !Number.isFinite(Date.parse(output.expires)))) return "plan_guard";
  if (output.watch && (!job.binding || !watchesEnabled(job.binding,output.to))) return "watch_disabled";
}

export async function checkFeatures(client: Backend, job: Job, output: Outbound, recipient?: Access): Check {
  if (job.research_parent && (!job.binding || !conversationalPilot(job.binding, output.to) ||
      !webSearchEnabled())) return "research_disabled";
  if (output.spokenId && (!recipient?.scopes.includes("tasks.read") || !output.expires ||
      !await speechAllowed(client, job, output.to))) return "authorization";
  if (output.weekPass) {
    if(!job.binding||!recipient?.scopes.includes("tasks.propose")||!output.personalLookup||!output.expires||
      !conversationalPilot(job.binding,output.to))return "authorization";
    const {managePass}=await import("@/lib/week/links");
    const status=await managePass(client,{family:recipient.family,actor:recipient.actor,channel:{job:job.id,claim:job.lease}},"status",output.weekPass).catch(()=>null);
    if(!status?.active)return "authorization";
  }
  if (output.weekVersion) {
    const {currentWeek}=await import("./family-planner");
    if (!recipient || !job.binding || !await currentWeek(client,{...job,binding:job.binding},recipient,output))
      return "authorization";
  }
  if (output.monitorRevision) {
    if (!job.binding || !recipient || !output.personalLookup || !output.expires ||
        !conversationalPilot(job.binding,output.to)) return "authorization";
    const check = await client.rpc("wa_monitor", { p_op:"valid", p_binding:job.binding, p_actor:recipient.actor,
      p_job:job.id, p_claim:job.lease, p_version:output.monitorRevision });
    if (check.error || check.data?.revision !== output.monitorRevision) return "authorization";
  }
  if (output.activityRead) {
    if (!job.binding || !output.personalLookup || !output.private || !output.expires ||
        !conversationalPilot(job.binding, output.to)) return "authorization";
    const check = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
    if (check.error) throw Error("Consent unavailable");
    if (!check.data) return "consent";
  }
  if (output.calendarRead && (!job.binding || !calendarReadEnabled(job.binding))) return "calendar_disabled";
  if (output.calendarWrite) {
    if (!job.binding || !calendarWriteFeatureEnabled(job.binding) ||
        !conversationalPilot(job.binding, output.to)) return "calendar_disabled";
    const consent = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
    if (consent.error) throw Error("Consent unavailable");
    if (!consent.data) return "consent";
  }
}

export async function checkContent(client: Backend, config: Config, job: Job, output: Outbound): Check {
  if (output.conversational || output.memoryRevision || output.familyMemoryRevision) {
    if (!job.binding || !(output.conversational ? conversationalPilot(job.binding, output.to) : whatsappPilot(job.binding))) return "pilot_disabled";
    const consent = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
    if (consent.error) throw Error("Consent unavailable");
    if (!consent.data) return "consent";
    const useContextRev = !output.learnedPlan && output.contextRevision !== undefined && consent.data.context_revision !== undefined;
    const liveRev = useContextRev ? (consent.data.context_revision ?? null) : (consent.data.revision ?? null);
    const expectedRev = useContextRev ? (output.contextRevision ?? null) : (output.memoryRevision ?? null);
    // Staging the first message can create an empty personal row after planning.
    // Accept only this job's exact ciphertext, never another writer's initialization.
    const initializedHere = expectedRev === null && !!output.initialMemoryDigest &&
      !!consent.data.revision && consent.data.context_revision == null && !!consent.data.sealed &&
      digest(config, "initial-memory", consent.data.sealed) === output.initialMemoryDigest;
    if (liveRev !== expectedRev && !initializedHere) return "personal_revision";
    // Context revisions survive automatic learning. Content revisions do not.
    if (output.familyMemoryRevision && consent.data.family_revision !== output.familyMemoryRevision)
      return "family_revision";
  }
  if ((output.deferred || output.fileSearch) && (!job.binding || !conversationalPilot(job.binding, output.to))) return "pilot_disabled";
  if (output.familyRevision) {
    if (!job.binding || !output.conversational) return "family_graph";
    const current = await authority(client, job);
    if (!current || (await loadFamily(client,config,job.binding,output.to,current))?.revision !== output.familyRevision)
      return "family_graph";
  }
  if (output.archiveMember && (!output.archiveDoc || !output.familyRevision || !output.calendarRead || !output.fileSearch))
    return "archive";
  if (output.archiveDoc) {
    const current = await authority(client, job);
    if (!current || !job.binding || !await archiveAllowed(client, { ...job, binding: job.binding }, current,
      output.archiveDoc, output.text, output.archiveMember)) return "archive";
    if (!output.archiveMember) output.text += "\nIm Familienarchiv öffnen https://ordilo.de/dokumente?doc=" + output.archiveDoc;
  }
  if (output.statusFile) {
    const status = await client.rpc("wa_file_status_allowed", { job: job.id, claim: job.lease, doc: output.statusFile });
    if (status.error) throw Error("File status check failed");
    if (!status.data) return "file_access";
  }
  if (output.fileRef) {
    if (!job.binding || !extendedPilot(job.binding, output.to)) return "file_access";
    const { data, error } = await client.rpc("wa_file_access", { job: job.id, claim: job.lease, doc: output.fileRef });
    if (error) throw new Error("File check failed");
    if (!data) return "file_access";
  }
}
