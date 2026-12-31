import "server-only";
import { getAiDataSharingStatus } from "@/lib/ai/consent";
import { isolatedReply } from "./isolated-answer";
import { captureRequest, captureSelection } from "@/lib/agent/capture";
import { caseCommand } from "@/lib/agent/cases";
import { conversationalPilot } from "@/lib/agent/capabilities";
import { privateNoteCommand } from "@/lib/agent/private-notes";
import { temporaryRequest } from "@/lib/agent/temporary";
import type { Config } from "./config";
import { authority, type Access, type Backend, type LinkedJob } from "./job";
import type { Inbound, Reply } from "./messages";
import type { privateRequests } from "./private-requests";
import { transcribeNote, type VoiceTiming } from "./voice";

// Turns a voice note into the text message the rest of the routing expects,
// or answers right away when the spoken words may not go any further.
export async function readVoiceNote(
  client: Backend, config: Config, job: LinkedJob, auth: Access, msg: Inbound,
  requests: ReturnType<typeof privateRequests>,
  timing: (sample: VoiceTiming) => void, routeTranscript: (text: string) => string,
): Promise<{ reply: Reply } | { msg: Inbound }> {
  const privateReply = (text: string) => ({ reply: { private: true, text } });
  if (!conversationalPilot(job.binding, msg.to) || !auth.scopes.includes("tasks.read")) {
    return privateReply("Sprachnachrichten sind hier noch nicht freigeschaltet. Schreib mir bitte kurz.");
  }
  if (!msg.voice) return privateReply("Nimm bitte direkt in WhatsApp eine Sprachnachricht auf.");
  const result = await transcribeNote(client, config, auth, msg.voice, async () => {
    const current = await authority(client, job);
    return current?.actor === auth.actor && current.family === auth.family;
  }, timing);
  if ("error" in result) return privateReply(result.error);
  if ("gaps" in result) {
    const { repairVoice, retryVoice } = await import("./voice-repair");
    if (msg.forwarded || msg.context || msg.part || msg.run || msg.afterFile || !msg.messageId ||
        (await getAiDataSharingStatus(auth.actor, client)) !== "granted") return privateReply(retryVoice);
    const current = await authority(client, job);
    if (current?.actor !== auth.actor || current.family !== auth.family || !current.scopes.includes("tasks.read"))
      return privateReply(retryVoice);
    const answer = await isolatedReply(client, job, auth, result.gaps, repairVoice);
    return { reply: { ...answer, personalLookup: true } };
  }
  if (captureSelection(result.text)) return privateReply("Bitte wähle die Nummern direkt als Textantwort auf die Vorschau aus.");
  const once = temporaryRequest(result.text);
  if (once !== undefined) return { reply: await requests.oneOff(once) };
  if (caseCommand(result.text)) return privateReply("Bitte schick Vorgänge direkt als Text.");
  if (privateNoteCommand(result.text)) return privateReply("Bitte schick private Notizen direkt als Text.");
  const spoken = captureRequest(result.text);
  if (spoken !== undefined) return { reply: await requests.sortThoughts(spoken) };
  return { msg: { command: "text", text: routeTranscript(result.text), to: msg.to, context: msg.context, forwarded:msg.forwarded } };
}
