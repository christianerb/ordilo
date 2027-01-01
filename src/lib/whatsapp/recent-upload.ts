import "server-only";
import { z } from "zod";
import type { UploadFocus } from "@/lib/agent/turn";
import { uploadExcerpts } from "@/lib/agent/upload-excerpts";
import { filePassages } from "./file-search";
import type { DialogAuth, DialogJob } from "./dialog-turn";
import type { Backend } from "./job";
import type { Reply } from "./messages";

type Source = { source: string; document: string; focus: UploadFocus };
type Lease = { job: number; claim: string };
type Owner = Pick<DialogAuth, "actor" | "family">;

// Look only at this sender's recent receipts. A search result, a pending
// consent decision or another upload must never silently select an older file.
export async function recentUpload(client: Backend, job: DialogJob): Promise<Source | undefined> {
  const end = Date.parse(job.received_at);
  if (!Number.isFinite(end)) return;
  const { data: rows, error } = await client.from("wa_jobs")
    .select("id,event_key,sent_digest,file_ref,file_origin,file_result,file_offer")
    .eq("binding", job.binding).eq("subject", job.subject).eq("phase", "sent")
    .lt("id", job.id).lte("received_at", job.received_at)
    .gte("received_at", new Date(end - 30 * 60_000).toISOString())
    .order("id", { ascending: false }).limit(8).abortSignal(AbortSignal.timeout(1500));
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
  const latest = rows[0];
  return { source: upload.event_key, document,
    focus: latest.id === upload.id || latest.file_origin === upload.id ? "current" : "earlier" };
}

const labels = {
  de: {
    photo: "Aus deinem letzten Foto", pdf: "Aus deiner letzten PDF-Datei",
    day: "Hinweis aus deiner Datei",
    pending: "Deine Datei ist angekommen. Ich lese sie noch ein.",
    wait: "Sobald sie fertig ist, antworte ich dir hier.",
    failed: "Deine Datei ist angekommen, aber ich konnte sie nicht einlesen.",
    missing: "Dazu finde ich keine eindeutige Stelle.",
    unavailable: "Ich kann deine Datei gerade nicht zuverlässig auslesen.",
  },
  en: {
    photo: "From your last photo", pdf: "From your last PDF", day: "Note from your file",
    pending: "I received your file and am still reading it.", wait: "I’ll reply here when it’s ready.",
    failed: "I received your file but couldn’t read it.", missing: "I couldn’t find a clear answer.",
    unavailable: "I can’t check your file reliably right now.",
  },
  es: {
    photo: "De tu última foto", pdf: "De tu último PDF", day: "Nota de tu archivo",
    pending: "Recibí tu archivo y todavía lo estoy leyendo.", wait: "Te responderé aquí cuando esté listo.",
    failed: "Recibí tu archivo, pero no pude leerlo.", missing: "No encuentro una respuesta clara.",
    unavailable: "Ahora no puedo revisar tu archivo con seguridad.",
  },
};

const copy = (language: string) => labels[language.split("-")[0].toLowerCase() as keyof typeof labels] ?? labels.de;
const privateAnswer = (text: string): Reply => ({ private: true, personalLookup: true, conversational: true, text });

// Called after the conversation's single reservation, or from its sealed
// continuation. Never persist excerpts in the dialogue or family memory.
export async function readUpload(client: Backend, auth: Owner, lease: Lease, doc: string,
  question: string, language: string, day?: string): Promise<Reply | "pending" | undefined> {
  const strings = copy(language);
  const access = await client.rpc("wa_file_access", { ...lease, doc });
  if (access.error || !access.data) return;
  const { data, error } = await client.from("documents")
    .select("status,mime_type,document_type,ocr_text,corrections_text")
    .eq("family_id", auth.family).eq("uploaded_by", auth.actor).eq("id", doc).is("secret", null).maybeSingle();
  if (error || !data || data.document_type === "credentials" || data.corrections_text) return;
  if (data.status === "failed") return day ? undefined : { ...privateAnswer(strings.failed), statusFile: doc };
  if (!["analyzed", "confirmed"].includes(data.status)) return "pending";
  const lines = await filePassages(client, doc, data.ocr_text, question, AbortSignal.timeout(5000), true);
  const quotes = await uploadExcerpts(auth.actor, lines, day ? { purpose: "day", day } : { purpose: "question", question });
  if (day && !quotes.length) return;
  const title = day ? strings.day : data.mime_type === "application/pdf" ? strings.pdf : strings.photo;
  const body = quotes.length ? quotes.map(line => "„" + line + "“").join("\n") : strings.missing;
  return { ...privateAnswer(title + "\n" + body), fileRef: doc };
}

export async function answerUpload(client: Backend, auth: Owner, lease: Lease, upload: Source,
  question: string, language: string, options: { day?: string; space?: number; defer?: (notice: string) => Promise<Reply | null> }) {
  const strings = copy(language);
  const unavailable = options.day ? undefined : privateAnswer(strings.unavailable);
  const reading = await readUpload(client, auth, lease, upload.document, question, language, options.day)
    .catch(() => privateAnswer(strings.unavailable));
  if (!reading) return unavailable;
  const text = reading === "pending" ? strings.pending : reading.text;
  if (options.space !== undefined && text.length > options.space) return;
  if (reading !== "pending" && !reading.fileRef && !reading.statusFile) return reading;
  const link = await client.rpc("wa_file_edit", {
    ...lease, kind: "reference", source_key: upload.source, reply_to: null,
    doc: upload.document, path: null, mime: null, sealed: null,
  });
  if (link.error || !link.data) return unavailable;
  if (reading !== "pending") return reading;
  if (options.defer) return options.defer(strings.pending + " " + strings.wait);
  return { ...privateAnswer(strings.pending), statusFile: upload.document };
}
