import "server-only";
import { z } from "zod";
import { cardCopy } from "@/lib/agent/card-copy";
import type { UploadFocus } from "@/lib/agent/turn";
import type { CalendarDayEntry } from "@/lib/agent/availability";
import { namedEvent, type UploadEvent } from "@/lib/agent/upload-event";
import { selectUpload } from "@/lib/agent/upload-excerpts";
import { quotable } from "@/lib/agent/document-plan";
import { berlinDay } from "@/lib/berlin-date";
import { filePassages } from "./file-search";
import type { DialogAuth, DialogJob } from "./dialog-turn";
import type { Backend } from "./job";
import type { Reply } from "./messages";

// since holds the times of this sender's messages after the file was last
// discussed. offer means a calendar card for the file is still open.
type Source = { source: string; document: string; focus: UploadFocus; waiting?: string[]; since?: string[]; offer?: boolean };
type Lease = { job: number; claim: string };
type Owner = Pick<DialogAuth, "actor" | "family">;

// Look only at this sender's recent receipts. A search result, a pending
// consent decision or another upload must never silently select an older file.
export async function recentUpload(client: Backend, job: DialogJob): Promise<Source | undefined> {
  const end = Date.parse(job.received_at);
  if (!Number.isFinite(end)) return;
  const { data: rows, error } = await client.from("wa_jobs")
    .select("id,event_key,sent_digest,file_ref,file_origin,file_result,file_offer,waiting_key,received_at,available_at,calendar_cipher")
    .eq("binding", job.binding).eq("subject", job.subject).eq("phase", "sent")
    .lt("id", job.id).lte("received_at", job.received_at)
    .gte("received_at", new Date(end - 24 * 3600_000).toISOString())
    .order("id", { ascending: false }).limit(16).abortSignal(AbortSignal.timeout(1500));
  if (error || !rows?.length) return;
  const upload = rows.find(row => row.file_ref || row.file_offer || row.file_result);
  if (!upload?.sent_digest || !upload.file_ref || upload.file_result || upload.file_offer) return;
  const document = z.uuid().safeParse(upload.file_ref).data;
  if (!document) return;
  // The job table supplies a candidate only. The existing receipt check
  // enforces the active claim, grants, consent, binding and source lifetime.
  const context = await client.rpc("wa_file_context", {
    job: job.id, claim: job.lease, reply_to: upload.sent_digest,
  });
  if (context.error || !context.data || context.data.source !== upload.event_key || context.data.document !== document) return;
  const related = (row: typeof upload) => row.id === upload.id || row.file_origin === upload.id;
  const last = rows.findIndex(related);
  const since = rows.slice(0, last).map(row => row.received_at);
  const nearby = end - 30 * 60_000;
  if (since.length && Date.parse(upload.received_at) < nearby) return;
  // Briefings never appear in this table. After a longer silence a pronoun or
  // a bare yes may answer one of them, so the speaker has to name the file.
  const fresh = !(Date.parse(rows[last].available_at) < nearby);
  // The upload's own arrival message is not a question.
  const waiting = rows.flatMap(row => row.file_origin === upload.id && row.waiting_key ? [row.waiting_key] : []);
  return { source: upload.event_key, document, ...(waiting.length && { waiting }), ...(since.length && { since }),
    ...(fresh && rows.some(row => related(row) && row.calendar_cipher) && { offer: true }),
    focus: since.length || !fresh ? "earlier" : "current" };
}

// Keep existing offline translations. The shared UI catalog translates
// other locales without exposing the request or any file data.
const offline = {
  en: {
    declined: "I won’t read the file.", unsaved: "I haven’t saved a calendar proposal.",
    queued: "Your question is already queued. You don’t need to ask again.",
    ready: "Yes, your file is ready.",
    photo: "From your last photo", pdf: "From your last PDF", day: "Note from your file",
    pending: "I received your file and am still reading it.", wait: "I’ll reply here when it’s ready.",
    failed: "I received your file but couldn’t read it.", missing: "I couldn’t find a clear answer.",
    unavailable: "I can’t check your file reliably right now.",
    filedPhoto: "Thanks for the photo! I’ve read it and filed it for your family.",
    filedPdf: "Thanks for the PDF! I’ve read it and filed it for your family.",
    withheld: "Thanks, the file is saved for your family. I won’t show its contents here.",
    invite: "Just ask me if you want to know something from it.",
    tasks: "This might need doing", review: "Confirm it in Ordilo to put it on your task list.",
  },
  es: {
    declined: "No leeré el archivo.", unsaved: "No he guardado una propuesta de calendario.",
    queued: "Ya tengo tu pregunta. No hace falta repetirla.",
    ready: "Sí, tu archivo está listo.",
    photo: "De tu última foto", pdf: "De tu último PDF", day: "Nota de tu archivo",
    pending: "Recibí tu archivo y todavía lo estoy leyendo.", wait: "Te responderé aquí cuando esté listo.",
    failed: "Recibí tu archivo, pero no pude leerlo.", missing: "No encuentro una respuesta clara.",
    unavailable: "Ahora no puedo revisar tu archivo con seguridad.",
    filedPhoto: "¡Gracias por la foto! La he leído y guardado para tu familia.",
    filedPdf: "¡Gracias por el PDF! Lo he leído y guardado para tu familia.",
    withheld: "Gracias, el archivo está guardado para tu familia. No muestro aquí su contenido.",
    invite: "Pregúntame si quieres saber algo del archivo.",
    tasks: "Esto podría estar pendiente", review: "Confírmalo en Ordilo para añadirlo a vuestra lista de tareas.",
  },
};
export async function uploadCopy(language: string, actor: string) {
  const local = offline[language.split("-")[0].toLowerCase() as keyof typeof offline];
  return local ? { labels: local, locale: language } : cardCopy("attachment", language, actor);
}

const privateAnswer = (text: string): Reply => ({ private: true, personalLookup: true, conversational: true, text });

type Options = {
  day?: string;
  listed?: CalendarDayEntry[];
  status?: boolean;
  summary?: boolean;
  waiting?: boolean;
  // The file has just been read and nobody has asked about it yet.
  arrival?: boolean;
  offer?: (event?: UploadEvent, missing?: "day" | "time") => Promise<Reply | undefined>;
  calendar?: (event: UploadEvent | undefined) => Promise<Reply>;
};

function describe(event: UploadEvent, locale: string) {
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "full", calendar: "gregory", timeZone: "UTC" })
    .format(new Date(event.day));
  // A printed date hides that an invitation is for today.
  const days = Math.round((Date.parse(event.day) - Date.parse(berlinDay())) / 86400000);
  const soon = days === 0 || days === 1
    ? new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(days, "day").replace(/^./u, first => first.toLocaleUpperCase(locale)) + ", "
    : "";
  const when = soon + date + " · " + event.start + (event.end ? "–" + event.end : "");
  return [event.title, when, event.location, event.additional && event.additional.label + " · " + event.additional.time,
    event.note].filter(Boolean).join("\n");
}

// WhatsApp rejects an interactive message with a longer body.
const cardLimit = 1024;

// Extracted tasks wait for the family's own check in Ordilo. Creating a second
// copy from the chat would leave a duplicate once the document is confirmed.
async function openItems(client: Backend, auth: Owner, doc: string, locale: string) {
  const { data } = await client.from("tasks").select("title,due_date").eq("family_id", auth.family)
    .eq("document_id", doc).eq("status", "open").order("due_date", { ascending: true }).limit(3);
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium", calendar: "gregory", timeZone: "UTC" });
  return (data ?? []).filter(row => quotable(row.title))
    .map(row => "• " + row.title + (row.due_date ? " · " + day.format(new Date(row.due_date)) : ""));
}

// Called after the conversation's single reservation, or from its sealed
// continuation. Never persist excerpts in the dialogue or family memory.
export async function readUpload(client: Backend, auth: Owner, lease: Lease, doc: string,
  question: string, language: string, options: Options = {}): Promise<Reply | "pending" | undefined> {
  const { day, calendar, status } = options;
  const { labels: strings, locale } = await uploadCopy(language, auth.actor);
  const access = await client.rpc("wa_file_access", { ...lease, doc });
  if (access.error || !access.data) return;
  const { data, error } = await client.from("documents")
    .select("status,mime_type,document_type,ocr_text,corrections_text,title,summary")
    .eq("family_id", auth.family).eq("uploaded_by", auth.actor).eq("id", doc).is("secret", null).maybeSingle();
  if (error || !data || data.document_type === "credentials" || data.corrections_text) return;
  if (data.status === "failed") return day ? undefined : { ...privateAnswer(strings.failed), statusFile: doc };
  if (!["analyzed", "confirmed"].includes(data.status)) return "pending";
  if (status || options.waiting) return { ...privateAnswer(status ? strings.ready : strings.queued),
    fileRef: doc, fileWork: options.waiting ? "release" : undefined };
  const lines = await filePassages(client, doc, data.ocr_text, question, AbortSignal.timeout(5000), true);
  const { quotes, event: read, missing } = await selectUpload(auth.actor, lines, calendar ? { purpose: "event" }
    : day ? { purpose: "day", day } : options.summary ? { purpose: "summary" } : { purpose: "question", question });
  const event = read && namedEvent(read, data.title, lines);
  if (calendar) return { ...privateAnswer(""), ...await calendar(event), fileRef: doc };
  if (day && !quotes.length) return;
  if (day && event && options.listed?.some(item =>
    item.start === event.start && [event.title, event.heading].some(title => item.title.toLowerCase() === title?.toLowerCase()))) return;
  const pdf = data.mime_type === "application/pdf";
  const title = day ? strings.day : options.arrival ? (pdf ? strings.filedPdf : strings.filedPhoto) + "\n"
    : pdf ? strings.pdf : strings.photo;
  const cited = quotes.map(line => "„" + line + "“").join("\n");
  // The archive's summary is written in German and describes the whole file.
  const told = options.arrival && !event && locale === "de" && data.summary?.trim();
  const items = options.arrival && !event ? await openItems(client, auth, doc, locale) : [];
  const body = event ? describe(event, locale) : (told && told.length <= 600 ? told : cited) || (options.arrival ? "" : strings.missing);
  const offer = await options.offer?.(event, missing).catch(() => undefined);
  const tasks = items.length > 0 && [strings.tasks, ...items, strings.review, "https://ordilo.de/dokumente?doc=" + doc].join("\n");
  const closing = offer?.text || (options.arrival && !tasks && strings.invite);
  const compose = (text: string) => [title + "\n" + text, tasks, closing].filter(Boolean).join("\n\n");
  let text = compose(body);
  if (event && offer?.buttons) {
    // A card shown again repeats the event itself, so it can stand alone last.
    const shorter = [{ ...event, note: undefined }, { ...event, note: undefined, location: undefined, additional: undefined }]
      .map(part => compose(describe(part, locale)));
    text = [text, ...shorter].find(option => option.length <= cardLimit) ?? title + "\n" + offer.text;
  }
  return { ...privateAnswer(text), ...offer, text, fileRef: doc };
}

export async function answerUpload(client: Backend, auth: Owner, lease: Lease, upload: Source,
  question: string, language: string, options: Options & { space?: number; defer?: (notice: string) => Promise<Reply | null> }) {
  const { labels: strings } = await uploadCopy(language, auth.actor);
  const unavailable = options.day ? undefined : privateAnswer(strings.unavailable);
  async function link() {
    const result = await client.rpc("wa_file_edit", {
      ...lease, kind: "reference", source_key: upload.source, reply_to: null,
      doc: upload.document, path: null, mime: null, sealed: null,
    });
    return !result.error && result.data;
  }
  // Authorize the source before preparing any signed card.
  const card = options.calendar || options.offer;
  if (card && !await link()) return unavailable;
  const reading = await readUpload(client, auth, lease, upload.document, question, language, options)
    .catch(() => privateAnswer(strings.unavailable));
  if (!reading) return unavailable;
  const text = reading === "pending" ? strings.pending : reading.text;
  if (options.space !== undefined && text.length > options.space) return;
  if (reading !== "pending" && !reading.fileRef && !reading.statusFile) return reading;
  if (!card && !await link()) return unavailable;
  if (reading !== "pending") return reading;
  const notice = strings.pending + " " + strings.wait;
  if (options.defer && !options.waiting) return options.defer(notice);
  const progress = options.status ? notice : options.waiting ? strings.queued : strings.pending;
  return { ...privateAnswer(progress), statusFile: upload.document };
}
