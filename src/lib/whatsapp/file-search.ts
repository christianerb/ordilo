import "server-only";
import { passages } from "@/lib/agent/document-answer";
import type { createClient } from "@/lib/supabase/admin";
import type { Reply } from "./messages";

export function fileSearchTerm(text: string) {
  const match = /^(?:bitte )?(?:such(?:e)?|finde?|durchsuche?) (?:mir )?(?:in )?(?:(?:meinen?|den|die) )?(?:whatsapp[ -]?)?(?:dateien|dokumenten?|pdfs|bildern?) (?:nach |mit |zu )?(.+)$/iu.exec(text.trim());
  return match?.[1].replace(/^[„"“]+|[.“"?!]+$/gu, "").trim();
}

type Client = ReturnType<typeof createClient>;
type SearchJob = { id: number; lease: string; binding: string };
type Owner = { actor: string; family: string };

const reply = (text: string) => ({ private: true, text, fileSearch: true });

export async function filePassages(client: Client, doc: string, fallback: string | null, text: string, signal: AbortSignal) {
  const pages = await client.from("document_pages").select("page_number,ocr_markdown")
    .eq("document_id", doc).order("page_number").limit(100).abortSignal(signal);
  if (pages.error) throw Error("Cannot read pages");
  return passages(pages.data.length ? pages.data : [{ page_number: null, ocr_markdown: fallback }], text);
}

export async function searchFiles(client: Client, job: SearchJob, auth: Owner, term: string): Promise<Reply> {
  const deadline = AbortSignal.timeout(15000);
  try {
    return await lookup(client, job, auth, term, deadline);
  } catch {
    console.warn("whatsapp.search_failed", { timeout: deadline.aborted });
    return reply("Ich konnte gerade nicht alle Dateien prüfen. Antworte direkt auf die Ablagebestätigung, wenn du sie noch hast.");
  }
}

async function lookup(client: Client, job: SearchJob, auth: Owner, term: string, deadline: AbortSignal) {
  const lease = { job: job.id, claim: job.lease };
  if (term.length < 3 || term.length > 100) return reply("Nenn mir ein kurzes Stichwort aus der Datei.");
  const consent = await client.from("user_consents").select("ai_data_sharing").eq("user_id", auth.actor)
    .abortSignal(deadline).maybeSingle();
  if (consent.error) throw Error("Consent unavailable");
  if (consent.data?.ai_data_sharing !== "granted") return reply("Prüfe bitte deine KI-Einwilligung in Ordilo.");
  // Only delivered uploads from this binding. Never search the general family archive.
  const recent = await client.from("wa_jobs").select("event_key,file_ref")
    .eq("binding", job.binding).lt("id", job.id).eq("phase", "sent")
    .not("file_ref", "is", null).not("sent_digest", "is", null)
    .gt("received_at", new Date(Date.now() - 86400000).toISOString()).order("id", { ascending: false }).limit(50).abortSignal(deadline);
  if (recent.error) throw Error("File lookup failed");
  const needle = term.toLocaleLowerCase("de");
  let pending = false;
  for (const source of recent.data) {
    deadline.throwIfAborted();
    const doc = source.file_ref;
    if (!doc) continue;
    const access = await client.rpc("wa_file_access", { ...lease, doc }).abortSignal(deadline);
    if (access.error) throw Error("File permission unavailable");
    if (!access.data) continue;
    const result = await client.from("documents").select("status,document_type,ocr_text,corrections_text")
      .eq("family_id", auth.family).eq("uploaded_by", auth.actor).eq("id", doc).abortSignal(deadline).maybeSingle();
    if (result.error) throw Error("Document unavailable");
    const file = result.data;
    if (!file || file.document_type === "credentials" || file.corrections_text || file.status === "failed") continue;
    if (!["analyzed", "confirmed"].includes(file.status)) { pending = true; continue; }
    const match = (await filePassages(client, doc, file.ocr_text, term, deadline))
      .find(line => line.text.toLocaleLowerCase("de").includes(needle));
    if (!match) continue;
    const link = await client.rpc("wa_file_edit", {
      ...lease, kind: "reference", source_key: source.event_key, reply_to: null,
      doc, path: null, mime: null, sealed: null,
    }).abortSignal(deadline);
    if (link.error || !link.data) return reply("Ich konnte die Datei gerade nicht mehr öffnen.");
    return { ...reply("Der neueste Treffer ist „" + match.text + "“\nAntworte hier, wenn du mehr dazu wissen willst."), fileRef: doc };
  }
  return reply(pending ? "Ich lese noch Dateien ein. Versuch es gleich noch mal." :
    "In deinen WhatsApp-Dateien der letzten 24 Stunden finde ich dazu nichts. Hast du ein anderes Stichwort?");
}
