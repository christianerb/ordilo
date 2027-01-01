import "server-only";
import { getAiDataSharingStatus } from "@/lib/ai/consent";
import { capturePreview } from "@/lib/agent/capture";
import { caseCommand } from "@/lib/agent/cases";
import { conversationalPilot } from "@/lib/agent/capabilities";
import { taskReview } from "@/lib/agent/forgotten";
import { privateNoteCommand } from "@/lib/agent/private-notes";
import { temporaryAnswer } from "@/lib/agent/temporary";
import { berlinDay } from "@/lib/berlin-date";
import { channelTaskReads } from "@/lib/channels/tasks";
import { digest, type Config } from "./config";
import { readCapture } from "./context";
import { isolatedReply } from "./isolated-answer";
import type { Access, Backend, LinkedJob } from "./job";
import type { Inbound, Reply } from "./messages";

// Requests the speaker wants kept apart from the regular conversation:
// one-off questions, sorted thoughts, private notes and private cases.
export function privateRequests(client: Backend, config: Config, job: LinkedJob, auth: Access, msg: Inbound) {
  async function oneOff(input: string): Promise<Reply> {
    if (!auth.scopes.includes("tasks.read") || !conversationalPilot(job.binding, msg.to) ||
        !msg.messageId || msg.context || msg.run || msg.forwarded || msg.part || msg.afterFile || job.research_parent)
      return { private: true, text: "Bitte schick eine einzelne eigene Nachricht ohne Zitat." };
    if (privateNoteCommand(input) || caseCommand(input))
      return { private: true, text: "Ich habe keinen Eintrag gespeichert. Stell deine Frage bitte ohne Notiz- oder Vorgangsbefehl." };
    if (await getAiDataSharingStatus(auth.actor, client) !== "granted")
      return { private: true, text: "Für eine Antwort ohne Gedächtnis brauche ich deine KI-Einwilligung." };
    return isolatedReply(client, job, auth, input, temporaryAnswer);
  }

  async function sortThoughts(input: string): Promise<Reply> {
    if (!auth.scopes.includes("tasks.read") || !conversationalPilot(job.binding, msg.to) ||
        !msg.messageId || msg.context || msg.run || msg.forwarded || msg.part || msg.afterFile || job.research_parent)
      return { private: true, text: "Bitte schick deine Gedanken direkt im verbundenen Chat." };
    if (await getAiDataSharingStatus(auth.actor, client) !== "granted")
      return { private: true, text: "Zum Sortieren brauche ich deine KI-Einwilligung in Ordilo." };
    let capture: string[] | undefined;
    const answer = await isolatedReply(client, job, auth, input, (actor, value, unavailable) =>
      capturePreview(actor, value, unavailable, rows => { capture = rows; }));
    return { ...answer, refs: capture ? {
      capture, visible: [], more: false, filter: { match: null, from: null, through: null },
    } : undefined };
  }

  async function selectThoughts(selection: number[]): Promise<Reply | null> {
    const invalid = { private: true, text: "Bitte antworte direkt auf die aktuelle Vorschau mit „Als Vorgänge: 1, 2“ und gültigen Nummern. Ich habe nichts gespeichert." };
    if (!selection.length || !msg.context || !msg.messageId || msg.run || msg.forwarded || msg.part || msg.afterFile ||
        job.research_parent || !auth.scopes.includes("tasks.read") || !conversationalPilot(job.binding, msg.to)) return invalid;
    const { data, error } = await client.rpc("wa_agent_context", {
      job: job.id, claim: job.lease, reply_to: digest(config, "sent", msg.context),
    });
    const quotes = !error && data ? readCapture(config, job.binding, auth, data) : undefined;
    if (!quotes || selection.some(n => n > quotes.length)) return invalid;
    const { memoryStore } = await import("./memory");
    return memoryStore(client, config, job, auth).handle({
      kind: "cases", action: "selection", titles: selection.map(n => quotes[n - 1]),
    }, msg.to);
  }

  async function notes(personal: NonNullable<ReturnType<typeof privateNoteCommand> | ReturnType<typeof caseCommand>>): Promise<Reply | null> {
    if (!msg.messageId || msg.context || msg.run || msg.forwarded || msg.part || msg.afterFile || job.research_parent ||
        !auth.scopes.includes("tasks.read") || !conversationalPilot(job.binding,msg.to))
      return {private:true,text:personal.kind === "cases" ? "Bitte schick Vorgänge direkt als Text im verbundenen Chat." : "Bitte schreib mir private Notizen direkt im verbundenen Chat."};
    const { memoryStore } = await import("./memory");
    if (personal.kind === "privateNotes" && personal.action === "clear") {
      const { familyNote } = await import("./family-notes");
      return familyNote(client, config, job, auth, msg,
        { action: "clear", permission: "explicit", language: "de", text: null, keywords: [] }, true);
    }
    const answer = await memoryStore(client,config,job,auth).handle(personal,msg.to);
    if (!answer || personal.kind !== "cases" || personal.action !== "forgotten") return answer;
    const reads = channelTaskReads(client, { binding: job.binding, provider: "whatsapp", digest: job.subject });
    const tasks = await taskReview(reads, berlinDay());
    return { ...answer, conversational: true, text: tasks + "\n\n" + answer.text };
  }

  return { oneOff, sortThoughts, selectThoughts, notes };
}
