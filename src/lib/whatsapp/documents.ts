import { createHash } from "node:crypto";
import { z } from "zod";
import { documentFollowup } from "@/lib/agent/document-followup";
import { readUpload, recentUpload } from "./recent-upload";
import { archiveEnabled } from "./selected-archive";
import "server-only";
import { contractAnswer, contractQuestion } from "@/lib/agent/contract-date";
import { conversationalPilot } from "@/lib/agent/capabilities";
import { filePassages, fileSearchTerm, refineFiles, searchFiles } from "./file-search";
import { memoryCommand } from "@/lib/agent/memory";
import { uploadArrival } from "./upload-arrival";
import { offerEvent, uploadCalendar } from "./upload-calendar";
import { calendarWrites } from "./permissions";
import { documentRequest, documentPlan, documentExtract, extractRequest, quotable, wantsPlan } from "@/lib/agent/document-plan";
import { checkReading, documentQuote, readDocument, readerPages, type CheckedReading, type DocumentLine } from "@/lib/agent/document-reading";
import { answerFromFile } from "@/lib/agent/document-answer";
import { hasAiDataSharingConsent } from "@/lib/ai/consent";
import { DAILY_MESSAGE_LIMIT } from "@/lib/ai/rate-limit";
import { buildStoragePath, documentIdForUploadKey } from "@/lib/api/storage";
import { billingEntitlementsEnabled, reserveMonthlyUsage, releaseMonthlyUsage } from "@/lib/billing/quota";
import type { createClient } from "@/lib/supabase/admin";
import { digest, equals, open, seal, type Config } from "./config";
import type { Inbound, Reply } from "./messages";
import { attachment, displayFilename, downloadMedia, extension, type Attachment } from "./media";

type Client = ReturnType<typeof createClient>;
type Job = { id: number; lease: string; event_key: string; binding: string; received_at: string; attempts?: number; subject?: string; proposal_id?: string | null };
type Access = { actor: string; family: string; scopes?: string[] };
type Lease = { job: number; claim: string };
const reply = (text: string): Reply => ({ private: true, text });
const uploadOffer = attachment.extend({
  filename: z.string().max(200).optional(), question: z.string().min(1).max(500).optional(),
});
const expired = reply("Diese Auswahl ist abgelaufen. Schick mir die Datei bitte noch einmal.");
const consent = reply("Für die Texterkennung brauche ich deine KI-Einwilligung in Ordilo.");
const saved = (fileRef: string, searchable: boolean) => ({
  ...reply(searchable ? "Danke, die Datei ist im Familienposteingang. Ich lese sie kurz und melde mich gleich."
    : "Die Datei ist im Familienposteingang angekommen. Ich lese sie gerade ein."),
  fileRef, fileWork: "process" as const,
});

type Upload = {
  source: string;
  context: string | null;
  media: Attachment;
  searchable: boolean;
  binding: string;
  to: string;
  filename?: string;
  hasQuestion?: boolean;
};

async function save(client: Client, config: Config, auth: Access, job: Job, upload: Upload) {
  const lease = { job: job.id, claim: job.lease };
  const { source, context, media, searchable, binding, to, filename, hasQuestion } = upload;
  const prefix = context === null ? "direct_" : "";
  const operationKey = "wa_" + source;
  const doc = documentIdForUploadKey(auth.family, auth.actor, operationKey);
  const bytes = await downloadMedia(config, media);
  if (!bytes) return reply("Ich konnte die Datei nicht prüfen. Schick bitte ein PDF, JPG oder PNG mit höchstens 4 MB.");
  // Give each upload attempt its own object. A delayed cleanup can never
  // remove the object selected by a new worker after lease expiry.
  const path = buildStoragePath(auth.family, doc, crypto.randomUUID(), "WhatsApp." + extension[media.mime_type]);
  const stage = await client.rpc("wa_file_edit", {
    ...lease, kind: prefix + "stage", source_key: source, reply_to: context, doc, path, mime: media.mime_type, sealed: null,
  });
  if (stage.error) throw new Error("Cannot stage file");
  if (!stage.data) return expired;
  const bucket = client.storage.from("documents");
  const stored = await bucket.upload(path, bytes, { contentType: media.mime_type, upsert: false });
  if (stored.error) throw new Error("Document upload failed");
  // Hash verified bytes, not a provider-supplied digest. Never expose a
  // cross-family file identifier or put a user filename into a Storage path.
  const fingerprint = digest(config, "upload:" + binding, createHash("sha256").update(bytes).digest("hex"));
  const failureKey = hasQuestion ? null : digest(config, "upload-failure", source);
  const { data, error } = await client.rpc("wa_commit_upload", {
    ...lease, source_key: source, reply_to: context, doc, path, mime: media.mime_type,
    metered: billingEntitlementsEnabled(), fingerprint, filename: displayFilename(filename, media.mime_type) ?? null,
    failure_key: failureKey,
    failure_body: failureKey && seal(config, "inbox:" + failureKey, {
      command: "other", text: "", to, afterFile: doc, ...(searchable ? { arrival: source } : { failureOnly: true }),
    }),
  });
  // An ambiguous transport failure may have committed. Never remove a committed object.
  if (error) throw new Error("Document checkpoint failed");
  if (!data) {
    return reply("Die Datei wurde nicht abgelegt. Bitte prüfe die Freigabe und das Dokumentlimit.");
  }
  if (data !== doc) {
    const known = { ...reply("Diese Datei ist schon in Ordilo. Ich habe sie nicht doppelt abgelegt."), fileRef: data };
    if (!searchable || hasQuestion) return known;
    // Sending a file again is a request to look at it, not only to file it.
    const reading = await readUpload(client, auth, lease, data, "", "de", { summary: true,
      offer: offerEvent(client, config, { ...job, binding }, auth, to, { doc: data, source }, "de") }).catch(() => undefined);
    return reading && reading !== "pending" && reading.fileRef
      ? { ...reading, conversational: undefined, text: known.text + "\n\n" + reading.text } : known;
  }
  return saved(doc, searchable);
}

export async function waitForFile(client: Client, config: Config, job: Job, msg: Inbound, doc: string, notice: string, uploadRead?: Inbound["uploadRead"],
  next = digest(config, "after-file", job.event_key)) {
  const { data, error } = await client.rpc("wa_wait_for_file", {
    job: job.id, claim: job.lease, doc, next_key: next,
    sealed: seal(config, "inbox:" + next, { command: "other", text: msg.text, to: msg.to, afterFile: doc, uploadRead }),
    acknowledgement: seal(config, "outbox:" + job.event_key, {
      ...reply(notice), to: msg.to, deferred: true,
      // A caption belongs to this upload itself. A separate question has a previous source.
      ...(msg.media ? { fileRef: doc, fileWork: "process" } : { statusFile: doc, fileWork: "release" }),
    }),
  });
  if (error) throw Error("File follow-up checkpoint failed");
  return data ? null : expired;
}

const unavailable = "Ich kann gerade keine weitere Frage beantworten.";
// One reservation per job, released when the model fails.
async function metered<T>(client: Client, auth: Access, lease: Lease, event: string, failed: string, run: () => Promise<T>) {
  const budget = await client.rpc("wa_reserve", { ...lease, budget: DAILY_MESSAGE_LIMIT });
  if (budget.error || !budget.data || budget.data.limited) return { stop: reply(unavailable) };
  const quota = { familyId: auth.family, metric: "chat_answer" as const, operationKey: "wa:" + event };
  const monthly = billingEntitlementsEnabled();
  if (monthly && !(await reserveMonthlyUsage(quota, client)).allowed) return { stop: reply("Euer Monatslimit für Fragen ist erreicht.") };
  try {
    return { value: await run() };
  } catch {
    if (monthly) await releaseMonthlyUsage(quota, client);
    return { stop: reply(failed) };
  }
}

const missing = {
  appointment: {
    day: "Ich finde keinen eindeutigen Tag. Welches Datum gilt für den Termin? Wenn du die Uhrzeit noch nicht weißt, reicht der Tag.",
    time: "Ich kann die Uhrzeit nicht sicher lesen. Schreib mir bitte die Uhrzeit in Ziffern, zum Beispiel 14:30 Uhr.",
    status: "Ich kann nicht sicher erkennen, ob der Termin noch gilt. Prüfe bitte den Brief. Ich habe nichts eingetragen.",
  },
  deadline: {
    day: "Ich finde keine eindeutige Frist. Für welchen Tag soll ich die Aufgabe vorbereiten?",
    time: "Ich finde keine eindeutige Frist. Für welchen Tag soll ich die Aufgabe vorbereiten?",
    status: "Ich kann nicht sicher erkennen, ob das noch offen ist. Prüfe bitte den Brief. Ich habe nichts eingetragen.",
  },
};
const inactiveText = {
  cancelled: "Im Dokument steht eine Absage.",
  settled: "Laut Dokument ist das schon erledigt.",
};
const printed = (quote: string) => quotable(quote) ? "Im Dokument steht: " + documentQuote(quote) : "";

function unresolved(result: Exclude<CheckedReading, { kind: "date" }>, calendar: boolean) {
  if (result.kind === "ask") return reply(missing[calendar ? "appointment" : "deadline"][result.missing]);
  return reply([inactiveText[result.state], printed(result.quote), "Ich habe nichts eingetragen."].filter(Boolean).join("\n"));
}

// The family compares the proposal with the letter before confirming it.
function withEvidence(proposal: Reply, { quote, caution }: Extract<CheckedReading, { kind: "date" }>): Reply {
  if (!proposal.buttons?.length) return proposal;
  const check = caution && (quotable(caution) ? "Prüfe auch diese Stelle: " + documentQuote(caution)
    : "Eine andere Stelle im Dokument könnte eine Absage sein. Prüfe bitte den Brief.");
  return { ...proposal, text: [printed(quote), check, proposal.text].filter(Boolean).join("\n") };
}

async function question(client: Client, auth: Access, lease: Lease, event: string, doc: string, text: string, defer?: () => Promise<Reply | null>,
  draft?: (lines: DocumentLine[]) => Promise<Reply | null>) {
  const access = await client.rpc("wa_file_access", { ...lease, doc });
  if (!access.data || access.error) return expired;
  const { data, error } = await client.from("documents").select("status,document_type,ocr_text,corrections_text")
    .eq("family_id", auth.family).eq("uploaded_by", auth.actor).eq("id", doc).maybeSingle();
  if (error || !data) return expired;
  if (data.status === "failed") return reply("Ich konnte diese Datei nicht einlesen.");
  if (!["analyzed", "confirmed"].includes(data.status)) return defer ? defer() : reply("Ich lese die Datei noch ein. Antworte gleich noch mal auf die Ablagebestätigung.");
  if (data.document_type === "credentials" || data.corrections_text) return reply("Diese Datei kann ich hier nicht zuverlässig zitieren.");
  const extract = extractRequest(text);
  const signal = AbortSignal.timeout(15000);
  const plan = wantsPlan(text);
  let choices = await filePassages(client, doc, data.ocr_text, text, signal, Boolean(draft || extract) || plan);
  if (!choices.length) return reply("Ich finde in dieser Datei keine lesbare Textstelle.");
  if (draft) return draft(choices);
  if (contractQuestion(text)) return { ...reply(contractAnswer(choices)), fileRef: doc };
  if (plan) return { ...reply(documentPlan(choices)), fileRef: doc };
  if (extract) {
    const answer = documentExtract(choices, extract);
    if (answer) return { ...reply(answer), fileRef: doc };
    // Never pass the local scanner's unrestricted window to a model.
    choices = await filePassages(client, doc, data.ocr_text, text, signal);
    if (!choices.length) return reply("Dazu finde ich im Dokument keine eindeutige Stelle.");
  }
  const answer = await metered(client, auth, lease, event,
    "Ich konnte die Stelle gerade nicht nachschlagen. Bitte versuch es noch einmal.",
    () => answerFromFile(auth.actor, text, choices));
  return answer.stop ?? { ...reply(answer.value), fileRef: doc };
}

export async function fileDialog(client: Client, config: Config, job: Job, auth: Access, msg: Inbound): Promise<Reply | null | undefined> {
  if (msg.command === "text" && memoryCommand(msg.text)) return;
  const lease = { job: job.id, claim: job.lease };
  if (msg.afterFile) {
    if (msg.failureOnly || msg.arrival) {
      const report = msg.arrival && await uploadArrival(client, config, job, auth, msg.to, { doc: msg.afterFile, source: msg.arrival });
      return { ...report || reply("Ich konnte diese Datei nicht einlesen. Schick sie bitte noch einmal als gut lesbares Bild oder als PDF ohne Passwort."), statusFile: msg.afterFile };
    }
    if (msg.uploadRead) {
      const { language, calendar, summary, offer, ...revisions } = msg.uploadRead;
      const doc = msg.afterFile;
      const reading = await readUpload(client, auth, lease, msg.afterFile, msg.text, language, {
        summary, offer: offer ? offerEvent(client, config, job, auth, msg.to, { doc, source: offer }, language) : undefined,
        calendar: calendar && uploadCalendar(client, config, job, auth, msg.to, { doc, source: calendar.source }, calendar.intent, language),
      }).catch(() => undefined);
      const answer = reading && reading !== "pending" ? reading : reply("Ich konnte die Datei nicht zuverlässig auslesen.");
      return { ...answer, ...revisions, deferred: true, statusFile: msg.afterFile };
    }
    const result = await question(client, auth, lease, job.event_key, msg.afterFile, msg.text);
    return result && { ...result, deferred: true, statusFile: msg.afterFile };
  }
  const searchable = conversationalPilot(job.binding, msg.to);
  const explicit = msg.command === "text" && documentRequest(msg.text);
  // "Mach daraus einen Termin" may refer to any quoted message.
  const request = explicit || (msg.command === "text" && msg.context && searchable && !msg.forwarded &&
    documentRequest(msg.text, true));
  const quote = reply("Antworte dafür direkt auf die Ablagebestätigung des Dokuments.");
  if (explicit && (msg.forwarded || !msg.context || !searchable)) {
    // An unquoted calendar request may still name the last received file.
    // Keep custom titles and the legacy task protocol bound to a quote.
    if (!msg.forwarded && !msg.context && searchable && explicit.calendar && !("customTitle" in explicit) &&
        job.subject && auth.scopes?.includes("tasks.read") &&
        await recentUpload(client, { ...job, subject: job.subject }).catch(() => undefined)) {
      const { dialog } = await import("./dialog");
      return dialog(client, config, { ...job, subject: job.subject }, { ...auth, scopes: auth.scopes }, msg);
    }
    return quote;
  }
  const term = msg.command === "text" && fileSearchTerm(msg.text);
  if (term) return searchable
    ? searchFiles(client, job, auth, term)
    : reply("Die Dateisuche ist hier noch nicht aktiv. Antworte direkt auf die Ablagebestätigung.");
  if (searchable) {
    const followup = await refineFiles(client, config, job, auth, msg);
    if (followup) return followup;
  }
  const button = (action: string, source: string) => action + ":" + source + ":" + digest(config, "file", action + ":" + source);
  const label = (source: string) => JSON.stringify(["file", job.binding, auth.actor, auth.family, source]);
  if (msg.media) {
    if (msg.caption && "skip" in msg.caption) return reply("Ich habe diese Datei nicht in Ordilo gespeichert.");
    if (!auth.scopes?.includes("tasks.read")) return reply("Bitte erlaube in Ordilo zuerst den Familienassistenten.");
    if (!await hasAiDataSharingConsent(auth.actor, client)) return consent;
    if (msg.confirmUpload || msg.caption) {
      // Also protect older sealed inbox entries without confirmUpload.
      const question = searchable && !msg.forwarded ? msg.caption?.question : undefined;
      const offer = await client.rpc("wa_file_edit", {
        ...lease, kind: "offer", source_key: job.event_key, reply_to: null, doc: null, path: null, mime: null,
        sealed: seal(config, label(job.event_key), { ...msg.media, filename: msg.filename, question }),
      });
      if (offer.error) throw Error("Cannot offer upload");
      if (!offer.data) return expired;
      return { ...reply("Soll ich die Datei für deine Familie in Ordilo speichern? Bisher habe ich sie nicht heruntergeladen." +
          (question ? " Erst nach deiner Bestätigung lese ich sie für deine Frage." : "")),
        buttons: [{ id: button("store", job.event_key), title: "Ja, ablegen" },
          { id: button("discard", job.event_key), title: "Abbrechen" }] };
    }
    // A worker can lose its lease after committing but before sending the receipt.
    const { data, error } = await client.rpc("wa_file_context", lease);
    if (error) throw new Error("Cannot check upload checkpoint");
    return data?.source === job.event_key && data.document
      ? saved(data.document, searchable)
      : await save(client, config, auth, job, {
        source: job.event_key, context: null, media: msg.media, searchable, binding: job.binding,
        to: msg.to, filename: msg.filename,
      });
  }
  // Legacy and current offers use the same signed actions.
  const action = msg.command === "button" && /^(store|discard):/.exec(msg.button ?? "")?.[1];
  const wants = msg.command === "text" && /^(leg(e)? (das|es) (mal )?(an|ab)|speicher(e)? (das|es))[.!]?$/i.test(msg.text);
  const continuation = searchable && !msg.forwarded && !msg.context && msg.command === "text" &&
    (documentFollowup(msg.text) || wantsPlan(msg.text) || extractRequest(msg.text));
  const asksAboutFile = /\b(dokument|datei|brief|pdf|schreiben|darin|da drin)\b/iu.test(msg.text) &&
    /^(wer|was|wieso|wann|wo|wie|bis|ab|welch|steht|ist|gibt)|\?$/iu.test(msg.text);
  if (!action && (msg.command !== "text" || (!msg.context && !wants && !asksAboutFile && !continuation))) return;
  if (action && !msg.context) return expired;
  const context = msg.context ? digest(config, "sent", msg.context) : undefined;
  const { data, error } = await client.rpc("wa_file_context", { ...lease, reply_to: context });
  if (error) throw new Error("Cannot load file context");
  if (searchable && msg.context && context && !msg.forwarded && !action && !request && !wants &&
      auth.scopes?.includes("tasks.read") && (!data || data.source === job.event_key)) {
    const old = await client.rpc("wa_quoted_upload", {
      ...lease, inbound_key: digest(config, "inbound", msg.context), receipt_key: context,
    });
    if (old.error) throw Error("Cannot check quoted upload");
    if (old.data) {
      const result = await question(client, auth, lease, job.event_key, old.data, msg.text);
      return result && { ...result, fileSearch: true };
    }
  }
  // The conversational reader can resolve unquoted questions after an
  // interruption. Keep explicit protocols and local, no-model reads intact.
  if (!action && !request && !wants && !msg.context && !msg.forwarded && !msg.run && searchable &&
      job.subject && auth.scopes?.includes("tasks.read") && (asksAboutFile || continuation) &&
      !wantsPlan(msg.text) && !extractRequest(msg.text) &&
      await recentUpload(client, { ...job, subject: job.subject }).catch(() => undefined)) return;
  if (!data) {
    if (action) return expired;
    if (request) return explicit ? quote : undefined;
    if (continuation && wantsPlan(msg.text) && /brief|dokument/iu.test(msg.text)) return quote;
    if (asksAboutFile && !wants && !msg.context && job.subject && auth.scopes?.includes("tasks.read") &&
        archiveEnabled(job.binding)) {
      // Keep consent and quota checks in the normal dialog, without opening web research.
      const { dialog } = await import("./dialog");
      return dialog(client,config,{ ...job, subject: job.subject },{ ...auth, scopes: auth.scopes },msg,undefined,true);
    }
    if (wants || asksAboutFile) return reply("Schick mir die Datei oder suche danach, etwa mit „Suche in meinen Dateien nach Elternabend“.");
    return;
  }
  if (action === "store" && data.source === job.event_key && data.document) return saved(data.document, searchable);
  if (!action && data.document) {
    if (wants) return reply("Diese Datei ist schon in Ordilo.");
    const link = await client.rpc("wa_file_edit", {
      ...lease, kind: "reference", source_key: data.source, reply_to: context ?? null,
      doc: data.document, path: null, mime: null, sealed: null,
    });
    if (!link.data) return expired;
    const doc = data.document;
    if (request) {
      const scopes = auth.scopes ?? [];
      if (!job.subject || !scopes.includes("tasks.read") || !scopes.includes("tasks.propose") ||
          !await hasAiDataSharingConsent(auth.actor, client)) return reply("Bitte prüfe zuerst deine Freigaben in Ordilo.");
      const subject = job.subject;
      const { calendar, title } = request;
      if (calendar && !calendarWrites(job.binding, msg.to, scopes)) return reply("Der Kalender ist hier nicht freigegeben.");
      const task = async (day: string) => {
        const { dialog } = await import("./dialog");
        return dialog(client, config, { ...job, subject }, { ...auth, scopes }, msg, { title, due_date: day });
      };
      return question(client, auth, lease, job.event_key, doc, msg.text, undefined, async lines => {
        // A retry after the checkpoint shows the stored proposal again.
        if (job.proposal_id && !calendar) return task("");
        if (calendar) {
          const { resumeCalendar } = await import("./calendar-actions");
          const resumed = await resumeCalendar(client, config, job, auth.family);
          if (resumed) return { ...resumed, fileRef: doc, refs: undefined };
        }
        if (!readerPages(lines)?.length) return reply("Der Brief ist zu lang, um ihn sicher zu prüfen. Welches Datum soll ich nehmen?");
        const read = await metered(client, auth, lease, job.event_key,
          "Ich konnte den Brief gerade nicht prüfen. Ich habe nichts eingetragen. Bitte versuch es noch einmal.",
          () => readDocument(auth.actor, lines, calendar));
        if (read.stop) return read.stop;
        const checked = checkReading(read.value, lines, calendar);
        if (checked.kind !== "date") return unresolved(checked, calendar);
        let result;
        if (calendar) {
          const { proposeCalendarAction } = await import("./calendar-actions");
          result = await proposeCalendarAction(client, config, job, auth.family, {
            action: "create", title, day: checked.day, start: checked.start, end: checked.end ?? undefined,
          });
        } else result = await task(checked.day);
        return result ? { ...withEvidence(result, checked), fileRef: doc, refs: undefined } : expired;
      });
    }
    return question(client, auth, lease, job.event_key, doc, msg.text,
      conversationalPilot(job.binding, msg.to) ? () => waitForFile(client, config, job, msg, doc,
        "Ich lese das Dokument noch ein. Sobald es fertig ist, antworte ich dir hier auf deine Frage.") : undefined);
  }
  if (!action) return reply("Tippe bitte unter meiner Frage auf „Ja, ablegen“ oder „Abbrechen“.");
  if (msg.forwarded || !auth.scopes?.includes("tasks.read") || !context || !data.offer || !equals(msg.button!, button(action, data.source))) return expired;
  if (action === "discard") {
    const result = await client.rpc("wa_file_edit", {
      ...lease, kind: "cancel", source_key: data.source, reply_to: context, sealed: null, path: null, doc: null, mime: null,
    });
    return result.data ? reply("Alles klar, ich lege die Datei nicht ab.") : expired;
  }
  if (!await hasAiDataSharingConsent(auth.actor, client)) return consent;
  const { question: caption, filename, ...media } = uploadOffer.parse(open(config, label(data.source), data.offer));
  const receipt = await save(client, config, auth, job, {
    source: data.source, context, media, searchable, binding: job.binding, to: msg.to, filename,
    hasQuestion: Boolean(searchable && caption),
  });
  if (!searchable || !caption || !receipt.fileRef) return receipt;
  const pending = await waitForFile(client, config, job, { ...msg, media, text: caption }, receipt.fileRef,
    "Die Datei ist im Familienposteingang. Sobald ich sie gelesen habe, antworte ich auf deine Frage.");
  return pending === null ? null : receipt;
}
