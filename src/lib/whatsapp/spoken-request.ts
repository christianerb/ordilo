import "server-only";
import {cardCopy, fillCopy} from "@/lib/agent/card-copy";
import { editRequests } from "@/lib/agent/family-requests";
import { resolveFamilyAssignee } from "@/lib/agent/family-names";
import { digest, equals, type Config } from "./config";
import { readSpokenRequest } from "./context";
import { eventLabel, inspectHandoff } from "./agenda-handoff";
import { loadFamily, profilesAllowed } from "./family";
import { decodeMergedMemory, memoryKey, memoryStore } from "./memory";
import type { Inbound, Reply } from "./messages";

type Args = Parameters<typeof memoryStore>;
const stale: Reply = { private: true, personalLookup: true, text: "Diese Anfrage ist nicht mehr aktuell. Ich habe niemanden gefragt." };
// An earlier tap may already have sent the request, so make no claim about it.
const outdated: Reply = { ...stale, text: "Diese Auswahl gilt nicht mehr. Schreib „Familienanfragen“. Dann siehst du den aktuellen Stand." };
const token = (config: Config, event: string, yes: boolean) =>
  "spoken-request:" + digest(config, "spoken-request", JSON.stringify([event, yes]));

export async function previewRequest(client: Args[0], config: Config, job: Args[2], auth: Args[3],
  msg: Inbound, name: string, text: string, language?:string): Promise<Reply> {
  if (!auth.scopes.includes("tasks.propose"))
    return { ...stale, text: "Zum Fragen brauche ich deine Schreibfreigabe. Ich habe niemanden benachrichtigt." };
  if (!auth.scopes.includes("tasks.read") || msg.forwarded ||
      msg.part || msg.context || msg.run || msg.afterFile || !profilesAllowed(job.binding, msg.to)) return stale;
  const consent = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
  if (consent.error || !consent.data) return stale;
  const family = await loadFamily(client, config, job.binding, msg.to, auth);
  if (!family) return stale;
  const memory = decodeMergedMemory(config, memoryKey(job.binding, auth), auth.family, consent.data);
  const candidate = editRequests(memory, { kind: "familyRequest", action: "ask", name, text },
    new Date(), family.graph);
  const target = candidate.next?.requests?.at(-1)?.to;
  if (!target) return { ...stale, text: candidate.text, conversational: true, memoryRevision: consent.data.revision ?? undefined, familyRevision: family.revision,
    familyMemoryRevision: consent.data.family_revision ?? undefined };
  const fullName = family.graph.members.find(m => m.id === target.member)?.name;
  if (!fullName || fullName.length > 70) return stale;
  const result = await inspectHandoff(client, config, job.binding, msg.to, auth, family.graph, text, target.member,
    new Date().toISOString());
  const handoff = result?.link;
  if (result?.problem || (handoff && memory.requests?.some(r =>
      r.handoff?.id === handoff.id && !r.answer && Date.parse(r.created) > Date.now() - 14 * 86400000)))
    return { ...stale, conversational: true, calendarRead: true, familyRevision: family.revision,
      memoryRevision: consent.data.revision ?? undefined, familyMemoryRevision: consent.data.family_revision ?? undefined,
      text: result?.problem ?? "Für diesen Termin ist bereits eine Übergabe offen. Ich habe niemanden gefragt." };
  const { labels } = await cardCopy("partner",language,auth.actor);
  const expires = new Date(Date.now() + 600000).toISOString();
  return {
    private: true, personalLookup: true, conversational: true, expires,
    memoryRevision: consent.data.revision ?? undefined, familyRevision: family.revision,
    calendarRead: handoff ? true : undefined,
    text: fillCopy(labels.request,{name:fullName}) + "\n„" + text + "“\n" +
      (result?.event ? "Übergabe für „" + eventLabel(result.event) + "“. Nach der Bestätigung übernimmt " +
        fullName + " die Zuständigkeit im Kalender.\n" : "") + labels.pending,
    buttons: [{ id: token(config, job.event_key, true), title: labels.send },
      { id: token(config, job.event_key, false), title: labels.cancel }],
    refs: { visible: [], more: false, filter: { match: null, from: null, through: null },
      spokenRequest: { ...target, handoff, name: fullName, text, expires, graph: family.revision, memory: consent.data.revision } },
  };
}

export async function decideRequest(client: Args[0], config: Config, job: Args[2], auth: Args[3],
  msg: Inbound): Promise<Reply | null> {
  if (msg.command !== "button" || !msg.context || !msg.button || msg.forwarded || msg.run || msg.part ||
      msg.afterFile || !auth.scopes.includes("tasks.propose") || !auth.scopes.includes("tasks.read") ||
      !profilesAllowed(job.binding, msg.to)) return outdated;
  const lease = { job: job.id, claim: job.lease };
  const [quoted, latest] = await Promise.all([
    client.rpc("wa_agent_context", { ...lease, reply_to: digest(config, "sent", msg.context) }),
    client.rpc("wa_agent_context", lease),
  ]);
  if (quoted.error || latest.error || !quoted.data || quoted.data.source !== latest.data?.source) return outdated;
  const draft = readSpokenRequest(config, job.binding, auth, quoted.data);
  if (!draft || Date.parse(draft.expires) <= Date.now()) return outdated;
  const cancel = equals(msg.button, token(config, quoted.data.source, false));
  if (!cancel && !equals(msg.button, token(config, quoted.data.source, true))) return outdated;
  // Sending changes the revision. Unchanged means this preview was never sent.
  const consent = await client.rpc("wa_memory_read", lease);
  if (consent.error || !consent.data || consent.data.revision !== draft.memory) return outdated;
  if (cancel) return { ...stale, text: "Verworfen. Ich habe niemanden gefragt." };
  const family = await loadFamily(client, config, job.binding, msg.to, auth);
  if (!family || family.revision !== draft.graph) return outdated;
  const target = resolveFamilyAssignee(draft.name, family.graph.members);
  if (target.status !== "matched" || target.member.id !== draft.member || target.member.linked_user_id !== draft.actor) return outdated;
  // The selected occurrence and responsibility must still match the card.
  const current = await inspectHandoff(client, config, job.binding, msg.to, auth, family.graph, draft.text, draft.member,
    new Date().toISOString());
  if (current?.problem || current?.link?.signature !== draft.handoff?.signature) return outdated;
  return memoryStore(client, config, job, auth).handle({ kind: "familyRequest", action: "ask", name: draft.name,
    handoff: draft.handoff,
    text: draft.text }, msg.to, undefined, "", { graph: family.revision, memory: consent.data.revision });
}
