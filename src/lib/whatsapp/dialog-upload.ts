import "server-only";
import type { UploadPlan } from "@/lib/agent/upload-excerpts";
import { digest } from "./config";
import type { Thread } from "./dialog-thread";
import { stale, type DialogTurn } from "./dialog-turn";
import { waitForFile } from "./documents";
import type { Reply } from "./messages";
import { answerUpload, uploadCopy } from "./recent-upload";
import { uploadCalendar, offerEvent } from "./upload-calendar";

export async function uploadReply(turn: DialogTurn, upload: NonNullable<Thread["upload"]>,
  plan: UploadPlan, profile: NonNullable<Thread["profile"]>, redisplay?: () => Promise<Reply>): Promise<Reply | null> {
  const { client, config, job, auth, msg, lease } = turn;
  const { intent, language, once } = plan;
  turn.once = once;
  const revisions = { memoryRevision: profile.personalRevision ?? undefined,
    contextRevision: profile.contextRevision ?? undefined };
  if (intent === "declined" || (intent === "calendarPreview" && once)) {
    const { labels } = await uploadCopy(language, auth.actor);
    return { private: true, personalLookup: true, conversational: true, ...revisions,
      text: intent === "declined" ? labels.declined : labels.unsaved };
  }
  const file = { doc: upload.document, source: upload.source };
  const calendar = intent === "calendarStatus" || intent === "calendarPreview" ? intent : undefined;
  const status = intent === "status";
  const summary = intent === "summary";
  // A repeated summary request shares the original delivery key even when
  // phrased differently. Keep distinct detail questions and actions separate.
  const key = digest(config, "upload-question", JSON.stringify([upload.source, intent, intent === "detail" && msg.text]));
  let waiting = status ? !!upload.waiting?.length : upload.waiting?.includes(key);
  if (!status && !waiting) {
    // Release clears waiting_key atomically with queuing the continuation.
    // It may still be behind this incoming turn in the serial inbox.
    const queued = await client.from("wa_jobs").select("id")
      .eq("event_key", key).eq("binding", job.binding).eq("subject", job.subject)
      .in("phase", ["inbox", "outbox"]).maybeSingle();
    if (queued.error) throw Error("Cannot check pending upload answer");
    waiting = !!queued.data;
  }
  const reading = await answerUpload(client, auth, lease, upload, msg.text, language, {
    status, waiting, summary,
    offer: summary && !once ? offerEvent(client, config, job, auth, msg.to, file, language, redisplay) : undefined,
    calendar: calendar && uploadCalendar(client, config, job, auth, msg.to, file, calendar, language, { redisplay, once }),
    defer: once || status ? undefined : notice => waitForFile(client, config, job, msg, upload.document, notice,
      { language, calendar: calendar && { intent: calendar, source: upload.source }, summary,
        ...(summary && { offer: upload.source }), ...revisions }, key),
  });
  if (reading === null) return null;
  return reading ? { ...reading, ...revisions } : stale;
}
