import "server-only";
import { learningFeatureEnabled } from "@/lib/agent/capabilities";
import { resolveFollowUp } from "@/lib/agent/family-intent";
import { markedNote, memoryCommand } from "@/lib/agent/memory";
import { readContext } from "./context";
import type { UncertainProfile } from "./dialog-profile";
import { reply, type DialogTurn } from "./dialog-turn";
import { profilesAllowed } from "./family";
import { memoryStore } from "./memory";
import type { Reply } from "./messages";
import { watchesEnabled } from "./reminders";

// Exact commands about notes, tone, permissions and profiles. An empty
// reply means that the edit already closed the job.
export async function memoryRequest(turn: DialogTurn):
  Promise<{ reply: Reply | null } | { uncertainProfile: UncertainProfile } | undefined> {
  const { client, config, job, auth, msg, enabled, conversational, lease } = turn;
  const memory = enabled && memoryCommand(msg.text);
  if (!memory) return;
  if (memory.kind === "familyRequest" && (!conversational || !profilesAllowed(job.binding, msg.to) ||
      !msg.messageId || msg.context || msg.part || msg.forwarded || msg.run || msg.afterFile || job.research_parent))
    return { reply: reply("Bitte schick Familienanfragen direkt als Text im verbundenen Chat mit freigegebenen Familienprofilen.") };
  if (memory.kind === "familyRequest" && memory.action === "ask") {
    const { previewRequest } = await import("./spoken-request");
    return { reply: await previewRequest(client, config, job, auth, msg, memory.name, memory.text) };
  }
  if (memory.kind==="detail" && memory.renew && (msg.part || msg.run || msg.afterFile || job.research_parent || !learningFeatureEnabled(job.binding)))
    return { reply: reply("Bitte bestätige die Routine direkt im verbundenen Chat mit aktivem Lernen.") };
  if (memory.kind === "shopping" && (!conversational || !msg.messageId || msg.context || msg.run || msg.part || msg.afterFile || job.research_parent || msg.forwarded))
    return { reply: reply("Bitte schick mir die Einkaufsliste direkt als eigenen Text im verbundenen Chat.") };
  if (memory.kind==="initiative" || memory.kind==="planHints") {
    if (!msg.messageId || msg.context || msg.run || msg.part || msg.afterFile || job.research_parent || msg.forwarded)
      return { reply: reply("Schick mir deine Entscheidung bitte direkt als Text.") };
    if (memory.enabled && !watchesEnabled(job.binding,msg.to)) return { reply: reply("Die Hinweise sind hier noch nicht verfügbar.") };
  }
  if ((memory.kind==="everydayPermission" || memory.kind==="planPermission") && (!msg.messageId || msg.context || msg.run || msg.part || msg.afterFile || job.research_parent))
    return { reply: reply("Schick mir deine Entscheidung bitte direkt als Text.") };
  if (msg.forwarded) return { reply: reply("Bitte schreib mir das selbst. Weitergeleitete Nachrichten ändern deine Notizen nicht.") };
  if ((memory.kind === "educationPermission" || memory.kind==="everydayPermission" || memory.kind==="planPermission" || memory.kind==="learningOn") && (memory.kind==="learningOn" || memory.allow) && !learningFeatureEnabled(job.binding))
    return { reply: reply("Automatisches Lernen ist für diesen Chat noch nicht verfügbar.") };
  if (memory.kind==="detail" && memory.remove && (msg.context || !msg.messageId)) return { reply: reply("Bitte schick mir die Löschung direkt als Text.") };
  if (((memory.kind==="detail" && !memory.remove) || ((memory.kind === "educationPermission" || memory.kind==="everydayPermission" || memory.kind==="planPermission") && memory.allow)) &&
      (!conversational || msg.context || !msg.messageId || !profilesAllowed(job.binding,msg.to)))
    return { reply: reply("Bitte schick mir das selbst per Text im verbundenen Familienchat.") };
  if (!auth.scopes.includes("tasks.read")) return { reply: reply("Bitte prüfe zuerst die Lesefreigabe in Ordilo.") };
  const store = memoryStore(client,config,job,auth);
  // Without a colon the same words can mean the opposite. An exact note is
  // still removed right away, everything else is for the model to understand.
  if (turn.canEditNotes && !msg.fragmentCount && !markedNote(msg.text) && (memory.kind === "add" ||
      (memory.kind === "remove" && !await store.hasNote(memory.note)))) return;
  // A greedy shortcut may have captured additional words. Keep real compound names local.
  if (conversational && !msg.context && !msg.part && !job.research_parent && profilesAllowed(job.binding,msg.to)) {
    if (memory.kind === "profiles" && memory.query.type === "birthday" && memory.query.name.includes(" ") &&
        !await store.hasProfile(memory.query.name,msg.to)) {
      const simple = /^([\p{L}-]+) (?:eigentlich|noch mal|nochmal)$/u.exec(memory.query.name);
      if (simple && await store.hasProfile(simple[1], msg.to))
        return { reply: await store.handle({ kind: "profiles", query: { type: "birthday", name: simple[1] } }, msg.to) };
      return { uncertainProfile: "birthday" };
    }
    if (memory.kind === "family" && memory.field === "school" && memory.person) {
      // The local parser recognizes German clauses. Only a singular subject pronoun
      // can inherit context. Unknown names never fall back to the last person.
      const pronoun = /^(?:er|sie|es)$/u.test(memory.person);
      if ((pronoun || memory.person.includes(" ")) && !await store.hasSubject(memory.person,msg.to)) {
        if (pronoun) {
          const history = await client.rpc("wa_agent_context", lease);
          const focus = !history.error && history.data && readContext(config,job.binding,auth,history.data)?.familyFocus;
          if (!focus) return { reply: reply("Wen genau meinst du?") };
          return { reply: await store.handle(resolveFollowUp("school",focus.person,memory.institution),msg.to,{ focus, current: msg.text }) };
        }
        return { uncertainProfile: "school" };
      }
    }
  }
  return { reply: await store.handle(memory,msg.to,undefined,msg.text) };
}
