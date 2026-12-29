import "server-only";
import type { createClient } from "@/lib/supabase/admin";
import { conversationalPilot, semanticTurnsEnabled, whatsappPilot } from "@/lib/agent/capabilities";
import type { TaskAccess } from "@/lib/agent/contracts";
import { resolveFamilyAssignee } from "@/lib/agent/family-names";
import { channelTaskReads } from "@/lib/channels/tasks";
import { researchCommand } from "./background";
import { digest, type Config } from "./config";
import { loadFamily, loadTaskAssignees } from "./family";
import type { Inbound, Reply } from "./messages";

export type DialogJob = {
  id: number; lease: string; event_key: string; subject: string; binding: string;
  research_parent?: number | null; received_at: string; proposal_id?: string | null;
};
export type DialogAuth = { actor: string; family: string; scopes: string[] };
export type DialogOptions = {
  unlinkedFileQuestion: boolean;
  transcribed: boolean;
  refresh?: () => Promise<{pause?:string; once?:boolean} | undefined>;
};
export const clean = (title: string) => title.replace(/[\s\u202a-\u202e\u2066-\u2069]+/gu, " ").slice(0, 200);
export const date = (day?: string | null) => day ? " · " + day.split("-").reverse().join(".") : "";
export const reply = (text: string): Reply => ({ private: true, text });
export const stale = reply("Diese Auswahl ist nicht mehr gültig. Bitte frag noch einmal.");

// Everything one message needs, resolved once. The modules around the
// dialog read it. Only taskAccess and once change while a turn runs.
export function dialogTurn(client: ReturnType<typeof createClient>, config: Config, job: DialogJob,
  auth: DialogAuth, msg: Inbound, options: DialogOptions) {
  const reads = channelTaskReads(client, { provider: "whatsapp", binding: job.binding, digest: job.subject });
  const enabled = whatsappPilot(job.binding);
  const conversational = conversationalPilot(job.binding, msg.to) && auth.scopes.includes("tasks.read");
  const lease = { job: job.id, claim: job.lease };
  const propose = auth.scopes.includes("tasks.propose");
  const button = (decision: string, key: string, locale?: string) => {
    const value = decision + ":" + key + (locale ? ":" + locale : "");
    return value + ":" + digest(config, "button", value);
  };
  let familyPromise: ReturnType<typeof loadFamily> | undefined;
  function getFamily() {
    if (!familyPromise) {
      familyPromise = loadFamily(client, config, job.binding, msg.to, auth).catch(() => undefined);
    }
    return familyPromise;
  }
  async function resolveAssignee(name: string): Promise<{ id: string; name: string } | "ambiguous" | null> {
    const family = await getFamily();
    if (!family) return null;
    const match = resolveFamilyAssignee(name, family.graph.members);
    if (match.status === "matched") return { id: match.member.id, name: match.member.name };
    if (match.status === "ambiguous") return "ambiguous";
    return null;
  }
  async function resolveTaskAssignees(taskIds: readonly string[]) {
    const family = await getFamily();
    return loadTaskAssignees(client, auth.family, taskIds, family?.graph.members);
  }
  // A conversational reply never enters wa_decide. Only the legacy task
  // interface and isolated replies have a fixed button-only protocol.
  const legacyButtons = !enabled || !conversational || !!msg.context ||
    !semanticTurnsEnabled();
  const shortAck = legacyButtons && /^(ja|ok|nein)[.!]?$/i.test(msg.text);
  const buttonHint = enabled
    ? "Tippe bitte direkt unter meinem Vorschlag auf den passenden Button. So weiß ich, welchen du meinst."
    : "Bitte tippe auf den Button unter dem Vorschlag.";
  // Notes are copied word for word. That needs one message the speaker typed
  // themselves, and the pass that tells a request from a story.
  const canAskNotes = conversational && semanticTurnsEnabled() && msg.command === "text" &&
    !!msg.messageId && !options.transcribed && !options.unlinkedFileQuestion && !msg.context && !msg.forwarded &&
    !msg.afterFile && !msg.part && !msg.run && !job.research_parent;
  return {
    canAskNotes, canEditNotes: canAskNotes && propose,
    client, config, job, auth, msg, ...options, reads, enabled, conversational, lease, propose, button,
    getFamily, resolveAssignee, resolveTaskAssignees, legacyButtons, shortAck, buttonHint,
    control: researchCommand(msg.text),
    // A sealed child inherits the language and ceiling, never a grant.
    // The dialog checks the actor's current scopes on every attempt.
    taskAccess: (msg.part ? msg.partAccess : undefined) as TaskAccess | undefined,
    // The speaker asked not to remember this exchange.
    once: false,
  };
}
export type DialogTurn = ReturnType<typeof dialogTurn>;
