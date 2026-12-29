import { TRANSCRIPTION_MODEL } from "@/lib/ai/models";
import "server-only";
import { retryVoice, withGaps } from "./voice-repair";
import { z } from "zod";
import { memoryCommand } from "@/lib/agent/memory";
import { getAiDataSharingStatus } from "@/lib/ai/consent";
import { reserveVoiceTranscription } from "@/lib/ai/voice-rate-limit";
import { meteredOpenAIFetch, withUsageScope } from "@/lib/analytics/api-usage";
import type { createClient } from "@/lib/supabase/admin";
import type { Config } from "./config";
import { downloadMedia, type VoiceNote } from "./media";

const transcript = z.object({
  text: z.string().trim().min(1).max(1500),
  logprobs: z.array(z.object({ token: z.string(), logprob: z.number() })).nullish(),
});
// A conservative retry signal, not a calibrated measure of word accuracy.
// Ignore uncertain punctuation. Older responses may omit token scores.
const retryBelow = Math.log(0.05);
const unavailable = { error: "Ich konnte dich gerade nicht verstehen. Schick mir eine kürzere Aufnahme oder schreib mir kurz." };

export type VoiceTiming = { downloadMs: number; transcriptionMs: number };

export async function transcribeNote(client: ReturnType<typeof createClient>, config: Config,
  auth: { actor: string; family: string }, media: VoiceNote, stillAllowed: () => Promise<boolean>,
  onTiming?: (sample: VoiceTiming) => void): Promise<{ text: string } | { error: string } | { gaps: string }> {
  const started = Date.now();
  let stage = "consent";
  try {
    if (await getAiDataSharingStatus(auth.actor, client) !== "granted") {
      return { error: "Für Sprachnachrichten brauche ich deine KI-Einwilligung in Ordilo." };
    }
    const key = process.env.OPENAI_API_KEY;
    if (!key) throw Error();
    stage = "quota";
    if (!(await reserveVoiceTranscription(client, auth.family)).allowed) {
      return { error: "Euer Tageslimit für Sprache ist erreicht. Schreib mir einfach hier weiter." };
    }
    stage = "download";
    const downloading = Date.now();
    const bytes = await downloadMedia(config, media);
    const downloadMs = Date.now() - downloading;
    if (!bytes) {
      console.warn("whatsapp.voice_failed", { stage: "validation", ms: Date.now() - started });
      return { error: "Ich konnte die Aufnahme nicht lesen. Nimm sie bitte noch mal direkt in WhatsApp auf. Bis zu zwei Minuten und 4 MB gehen." };
    }
    stage = "authority";
    const [allowed, consent] = await Promise.all([stillAllowed(), getAiDataSharingStatus(auth.actor, client)]);
    if (!allowed || consent !== "granted") return unavailable;
    stage = "transcription";
    const body = new FormData();
    body.append("file", new Blob([new Uint8Array(bytes)], { type: "audio/ogg" }), "voice.ogg");
    body.append("model", TRANSCRIPTION_MODEL);
    // Let the provider detect the language, including code-switching.
    body.append("include[]", "logprobs");
    const transcribing = Date.now();
    const response = await withUsageScope({ operation: "whatsapp_voice", userId: auth.actor }, () =>
      meteredOpenAIFetch("https://api.openai.com/v1/audio/transcriptions", {
        method: "POST", headers: { Authorization: "Bearer " + key }, body,
        signal: AbortSignal.timeout(10000), redirect: "error", cache: "no-store",
      }));
    if (!response.ok) {
      console.warn("whatsapp.voice_failed", { stage, status: response.status, ms: Date.now() - started });
      return { error: "Die Spracherkennung ist gerade nicht erreichbar. Schreib mir kurz oder versuch es später noch mal." };
    }
    const { text, logprobs } = transcript.parse(await response.json());
    const transcriptionMs = Date.now() - transcribing;
    console.info("whatsapp.voice_processed", { downloadMs, transcriptionMs, ms: Date.now() - started });
    onTiming?.({ downloadMs, transcriptionMs });
    // Speech recognition must never silently change preferences or account state.
    const memory = memoryCommand(text);
    if (memory?.kind === "privateNotes") {
      return { error: "Ich habe nichts mit der Familie geteilt. Für eine private Notiz schreib mir „Privat: …“ als Text." };
    }
    if ((memory && memory.kind !== "shopping" && memory.kind !== "profiles" && memory.kind !== "lookup" && memory.kind !== "family" && memory.kind !== "resume" && memory.kind !== "topics") || /^(?:stopp?|ordilo\s+[\w-]{32})[.!?]?$/i.test(text)) {
      return { error: "Schreib mir das bitte als Text, damit ich nichts falsch verstehe." };
    }
    if (logprobs?.some(({ token, logprob }) => /[\p{L}\p{N}]/u.test(token) && logprob < retryBelow)) {
      const gaps = withGaps(text, logprobs, retryBelow);
      return gaps ? { gaps } : { error: retryVoice };
    }
    return { text };
  } catch {
    console.warn("whatsapp.voice_failed", { stage, ms: Date.now() - started });
    return unavailable;
  }
}
