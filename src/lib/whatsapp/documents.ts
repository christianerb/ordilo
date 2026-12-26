import { documentFollowup } from "@/lib/agent/document-followup";
import { archiveEnabled } from "./selected-archive";
import "server-only";
import { contractAnswer, contractQuestion } from "@/lib/agent/contract-date";
import { conversationalPilot } from "@/lib/agent/capabilities";
import { filePassages, fileSearchTerm, refineFiles, searchFiles } from "./file-search";
import { memoryCommand } from "@/lib/agent/memory";
import { calendarWrites } from "./permissions";
import { documentDate, documentRequest, documentPlan, wantsPlan } from "@/lib/agent/document-plan";
import { answerFromFile } from "@/lib/agent/document-answer";
import { hasAiDataSharingConsent } from "@/lib/ai/consent";
import { DAILY_MESSAGE_LIMIT } from "@/lib/ai/rate-limit";
import { buildStoragePath, documentIdForUploadKey } from "@/lib/api/storage";
import { billingEntitlementsEnabled, reserveMonthlyUsage, releaseMonthlyUsage } from "@/lib/billing/quota";
import type { createClient } from "@/lib/supabase/admin";
import { digest, equals, open, seal, type Config } from "./config";
import type { Inbound, Reply } from "./messages";
import { attachment, downloadMedia, extension, type Attachment } from "./media";

type Client = ReturnType<typeof createClient>;
type Job = { id: number; lease: string; event_key: string; binding: string; received_at: string; subject?: string; proposal_id?: string | null };
type Access = { actor: string; family: string; scopes?: string[] };
type Lease = { job: number; claim: string };
const reply = (text: string): Reply => ({ private: true, text });
const expired = reply("Diese Auswahl ist abgelaufen. Schick mir die Datei bitte noch einmal.");
const consent = reply("Für die Texterkennung brauche ich deine KI-Einwilligung in Ordilo.");
const saved = (fileRef: string, searchable: boolean) => ({
  ...reply("Die Datei ist im Familienposteingang angekommen. Ich lese sie ein und lege sie für eure Familie ab." +
    (searchable ? " Antworte hier mit deiner Frage. Später geht auch „Suche in meinen Dateien nach Elternabend“." : "")),
  fileRef,
});

async function save(client: Client, config: Config, auth: Access, lease: Lease, source: string, context: string | null, media: Attachment, searchable: boolean) {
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
  const upload = await bucket.upload(path, bytes, { contentType: media.mime_type, upsert: false });
  if (upload.error) throw new Error("Document upload failed");
  const { data, error } = await client.rpc("wa_file_edit", {
    ...lease, kind: prefix + (billingEntitlementsEnabled() ? "save_metered" : "save"), source_key: source, reply_to: context, doc, path, mime: media.mime_type, sealed: null,
  });
  // An ambiguous transport failure may have committed. Never remove a committed object.
  if (error) throw new Error("Document checkpoint failed");
  if (!data) {
    return reply("Die Datei wurde nicht abgelegt. Bitte prüfe die Freigabe und das Dokumentlimit.");
  }
  return saved(doc, searchable);
}

export async function waitForFile(client: Client, config: Config, job: Job, msg: Inbound, doc: string, notice: string) {
  const next = digest(config, "after-file", job.event_key);
  const { data, error } = await client.rpc("wa_wait_for_file", {
    job: job.id, claim: job.lease, doc, next_key: next,
    sealed: seal(config, "inbox:" + next, { command: "other", text: msg.text, to: msg.to, afterFile: doc }),
    acknowledgement: seal(config, "outbox:" + job.event_key, {
      ...reply(notice), to: msg.to, deferred: true,
      // A caption belongs to this upload itself. A separate question has a previous source.
      ...(msg.media ? { fileRef: doc } : { statusFile: doc }),
    }),
  });
  if (error) throw Error("File follow-up checkpoint failed");
  return data ? null : expired;
}

async function question(client: Client, auth: Access, lease: Lease, event: string, doc: string, text: string, defer?: () => Promise<Reply | null>,
  draft?: (lines: { text: string }[]) => Promise<Reply | null>) {
  const access = await client.rpc("wa_file_access", { ...lease, doc });
  if (!access.data || access.error) return expired;
  const { data, error } = await client.from("documents").select("status,document_type,ocr_text,corrections_text")
    .eq("family_id", auth.family).eq("uploaded_by", auth.actor).eq("id", doc).maybeSingle();
  if (error || !data) return expired;
  if (data.status === "failed") return reply("Ich konnte diese Datei nicht einlesen.");
  if (!["analyzed", "confirmed"].includes(data.status)) return defer ? defer() : reply("Ich lese die Datei noch ein. Antworte gleich noch mal auf die Ablagebestätigung.");
  if (data.document_type === "credentials" || data.corrections_text) return reply("Diese Datei kann ich hier nicht zuverlässig zitieren.");
  const choices = await filePassages(client, doc, data.ocr_text, text, AbortSignal.timeout(15000));
  if (!choices.length) return reply("Ich finde in dieser Datei keine lesbare Textstelle.");
  if (draft) return draft(choices);
  if (contractQuestion(text)) return { ...reply(contractAnswer(choices)), fileRef: doc };
  if (wantsPlan(text)) return { ...reply(documentPlan(choices)), fileRef: doc };
  const budget = await client.rpc("wa_reserve", { ...lease, budget: DAILY_MESSAGE_LIMIT });
  if (budget.error || !budget.data || budget.data.limited) return reply("Ich kann gerade keine weitere Frage beantworten.");
  const quota = { familyId: auth.family, metric: "chat_answer" as const, operationKey: "wa:" + event };
  const monthly = billingEntitlementsEnabled();
  if (monthly && !(await reserveMonthlyUsage(quota, client)).allowed) return reply("Euer Monatslimit für Fragen ist erreicht.");
  try {
    return { ...reply(await answerFromFile(auth.actor, text, choices)), fileRef: doc };
  } catch {
    if (monthly) await releaseMonthlyUsage(quota, client);
    return reply("Ich konnte die Stelle gerade nicht nachschlagen. Bitte versuch es noch einmal.");
  }
}

export async function fileDialog(client: Client, config: Config, job: Job, auth: Access, msg: Inbound): Promise<Reply | null | undefined> {
  if (msg.command === "text" && memoryCommand(msg.text)) return;
  const lease = { job: job.id, claim: job.lease };
  if (msg.afterFile) {
    const result = await question(client, auth, lease, job.event_key, msg.afterFile, msg.text);
    return result && { ...result, deferred: true, statusFile: msg.afterFile };
  }
  const searchable = conversationalPilot(job.binding, msg.to);
  const request = msg.command === "text" && documentRequest(msg.text);
  const quote = reply("Antworte dafür direkt auf die Ablagebestätigung des Dokuments.");
  if (request && (!msg.context || !searchable)) return quote;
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
    // A worker can lose its lease after committing but before sending the receipt.
    const { data, error } = await client.rpc("wa_file_context", lease);
    if (error) throw new Error("Cannot check upload checkpoint");
    const receipt = data?.source === job.event_key && data.document
      ? saved(data.document, searchable)
      : await save(client, config, auth, lease, job.event_key, null, msg.media, searchable);
    if (!searchable || !receipt.fileRef || !msg.caption || msg.forwarded) return receipt;
    const pending = await waitForFile(client, config, job, { ...msg, text: msg.caption.question }, receipt.fileRef,
      "Die Datei ist im Familienposteingang angekommen. Sobald ich sie gelesen habe, antworte ich auf deine Frage.");
    return pending === null ? null : receipt;
  }
  // Old signed offers can still be answered during the rollout.
  const action = msg.command === "button" && /^(store|discard):/.exec(msg.button ?? "")?.[1];
  const wants = msg.command === "text" && /^(leg(e)? (das|es) (mal )?(an|ab)|speicher(e)? (das|es))[.!]?$/i.test(msg.text);
  const continuation = searchable && !msg.forwarded && !msg.context && msg.command === "text" &&
    (documentFollowup(msg.text) || wantsPlan(msg.text));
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
  if (!data) {
    if (action) return expired;
    if (request) return quote;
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
      return question(client, auth, lease, job.event_key, doc, msg.text, undefined, async lines => {
        const date = documentDate(lines, request.calendar);
        if (!date) return reply("Ich finde keine eindeutige Frist oder Uhrzeit. Schreib mir bitte Titel, Datum und bei Terminen die Uhrzeit.");
        let result;
        if (request.calendar) {
          if (!calendarWrites(job.binding, msg.to, scopes)) return reply("Der Kalender ist hier nicht freigegeben.");
          const { calendarAction } = await import("./calendar-actions");
          const text = "Termin " + request.title + " am " + date.day.split("-").reverse().join(".") + " um " + date.time;
          result = await calendarAction(client, config, job, { ...msg, text }, auth.family);
        } else {
          const { dialog } = await import("./dialog");
          result = await dialog(client, config, { ...job, subject }, { ...auth, scopes }, msg,
            { title: request.title, due_date: date.day });
        }
        return result ? { ...result, fileRef: doc, refs: undefined } : expired;
      });
    }
    return question(client, auth, lease, job.event_key, doc, msg.text,
      conversationalPilot(job.binding, msg.to) ? () => waitForFile(client, config, job, msg, doc,
        "Ich lese das Dokument noch ein. Sobald es fertig ist, antworte ich dir hier auf deine Frage.") : undefined);
  }
  if (!action) return reply("Tippe bitte unter meiner Frage auf „Ja, ablegen“ oder „Abbrechen“.");
  if (!context || !data.offer || !equals(msg.button!, button(action, data.source))) return expired;
  if (action === "discard") {
    const result = await client.rpc("wa_file_edit", {
      ...lease, kind: "cancel", source_key: data.source, reply_to: context, sealed: null, path: null, doc: null, mime: null,
    });
    return result.data ? reply("Alles klar, ich lege die Datei nicht ab.") : expired;
  }
  const media = attachment.parse(open(config, label(data.source), data.offer));
  return save(client, config, auth, lease, data.source, context, media, searchable);
}
