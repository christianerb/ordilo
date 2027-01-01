import "server-only";
import type { Reply } from "./messages";
import { learningFeatureEnabled } from "@/lib/agent/capabilities";
import { profilesAllowed } from "./family";
import { markedNote, memoryCommand } from "@/lib/agent/memory";
import { memoryStore } from "./memory";
import { watchesEnabled } from "./reminders";
import { reply, type DialogTurn } from "./dialog-turn";

// Only explicit account controls may run before conversational planning.
export async function memoryRequest(turn: DialogTurn): Promise<Reply | null | undefined> {
  const { client, config, job, auth, msg, enabled, conversational, unlinkedFileQuestion } = turn;
  const memory = enabled && !unlinkedFileQuestion && memoryCommand(msg.text);
  // A delimiter identifies a possible note, never its audience. Let the
  // interpreter read the whole request, including corrections and exclusions.
  if (memory && (memory.kind === "add" || memory.kind === "replace")) {
    if (!conversational || !auth.scopes.includes("tasks.propose"))
      return { ...reply("Gemeinsame Notizen brauchen eine Bestätigung. Ich habe nichts gespeichert."), personalLookup: true };
    return;
  }
  if (memory && conversational && ["remove", "clear", "learningOff"].includes(memory.kind)) {
    if (!auth.scopes.includes("tasks.propose") || msg.fragmentCount || turn.transcribed ||
        msg.forwarded || msg.context || msg.afterFile || msg.part || msg.run || job.research_parent) return;
    if (memory.kind === "clear") {
      const { familyNote } = await import("./family-notes");
      return familyNote(client, config, job, auth, msg,
        { action: "clear", permission: "explicit", language: "de", text: null, keywords: [] });
    }
    if (memory.kind === "remove" && !markedNote(msg.text, memory) &&
        !await memoryStore(client, config, job, auth).hasNote(memory.note)) return;
  }
  const semanticStyle = conversational && memory &&
    (memory.kind === "length" || memory.kind === "tone" || memory.kind === "style");
  if (memory && !semanticStyle) {
    if (memory.kind === "familyRequest" && (!conversational || !profilesAllowed(job.binding, msg.to) ||
        !msg.messageId || msg.context || msg.part || msg.forwarded || msg.run || msg.afterFile || job.research_parent))
      return reply("Bitte schick Familienanfragen direkt als Text im verbundenen Chat mit freigegebenen Familienprofilen.");
    if (memory.kind === "familyRequest" && memory.action === "ask") {
      const { previewRequest } = await import("./spoken-request");
      return previewRequest(client, config, job, auth, msg, memory.name, memory.text);
    }
    if (memory.kind==="detail" && memory.renew && (msg.part || msg.run || msg.afterFile || job.research_parent || !learningFeatureEnabled(job.binding)))
      return reply("Bitte bestätige die Routine direkt im verbundenen Chat mit aktivem Lernen.");
    if (memory.kind === "shopping" && (!conversational || !msg.messageId || msg.context || msg.run || msg.part || msg.afterFile || job.research_parent || msg.forwarded))
      return reply("Bitte schick mir die Einkaufsliste direkt als eigenen Text im verbundenen Chat.");
    // A structured-looking shopping message must never write through the
    // old memory store when the week planner delegates it to conversation.
    if (memory.kind === "shopping" && memory.op !== "list") return;
    if (memory.kind==="initiative" || memory.kind==="planHints") {
      if (!msg.messageId || msg.context || msg.run || msg.part || msg.afterFile || job.research_parent || msg.forwarded)
        return reply("Schick mir deine Entscheidung bitte direkt als Text.");
      if (memory.enabled && !watchesEnabled(job.binding,msg.to)) return reply("Die Hinweise sind hier noch nicht verfügbar.");
    }
    if ((memory.kind==="everydayPermission" || memory.kind==="planPermission") && (!msg.messageId || msg.context || msg.run || msg.part || msg.afterFile || job.research_parent))
      return reply("Schick mir deine Entscheidung bitte direkt als Text.");
    if (msg.forwarded) return reply("Bitte schreib mir das selbst. Weitergeleitete Nachrichten ändern deine Notizen nicht.");
    if ((memory.kind === "educationPermission" || memory.kind==="everydayPermission" || memory.kind==="planPermission" || memory.kind==="learningOn") && (memory.kind==="learningOn" || memory.allow) && !learningFeatureEnabled(job.binding))
      return reply("Automatisches Lernen ist für diesen Chat noch nicht verfügbar.");
    if (memory.kind==="detail" && memory.remove && (msg.context || !msg.messageId)) return reply("Bitte schick mir die Löschung direkt als Text.");
    if (((memory.kind==="detail" && !memory.remove) || ((memory.kind === "educationPermission" || memory.kind==="everydayPermission" || memory.kind==="planPermission") && memory.allow)) &&
        (!conversational || msg.context || !msg.messageId || !profilesAllowed(job.binding,msg.to)))
      return reply("Bitte schick mir das selbst per Text im verbundenen Familienchat.");
    if (!auth.scopes.includes("tasks.read")) return reply("Bitte prüfe zuerst die Lesefreigabe in Ordilo.");
    const store = memoryStore(client,config,job,auth);
    return store.handle(memory,msg.to,undefined,msg.text);
  }
}
