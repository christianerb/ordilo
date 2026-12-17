import "server-only";
import { passages } from "@/lib/agent/document-answer";
import { getAiDataSharingStatus } from "@/lib/ai/consent";
import type { createClient } from "@/lib/supabase/admin";
import type { Reply } from "./messages";

export function fileSearchTerm(text: string) {
  const match = /^(?:bitte )?(?:such(?:e)?|finde?|durchsuche?) (?:mir )?(?:in )?(?:(?:meinen?|den|die) )?(?:whatsapp[ -]?)?(?:dateien|dokumenten?|pdfs|bildern?) (?:nach |mit |zu )?(.+)$/iu.exec(text.trim());
  return match?.[1].replace(/^[„"“]+|[.“"?!]+$/gu, "").trim();
}

type Client = ReturnType<typeof createClient>;
type SearchJob = { id: number; lease: string; binding: string };
type Owner = { actor: string; family: string };

export async function searchFiles(client: Client, job: SearchJob, auth: Owner, term: string): Promise<Reply> {
  const reply = (text: string) => ({ private: true, text });
  const lease = { job: job.id, claim: job.lease };
  if (term.length < 3 || term.length > 100) return reply("Nenn mir ein kurzes Stichwort aus der Datei.");
  if (await getAiDataSharingStatus(auth.actor, client) !== "granted") return reply("Prüfe bitte deine KI-Einwilligung in Ordilo.");
  // Only delivered uploads from this binding. Never search the general family archive.
  const recent = await client.from("wa_jobs").select("event_key,file_ref")
    .eq("binding", job.binding).lt("id", job.id).eq("phase", "sent")
    .not("file_ref", "is", null).not("sent_digest", "is", null)
    .gt("received_at", new Date(Date.now() - 86400000).toISOString()).order("id", { ascending: false }).limit(50);
  if (recent.error) throw Error("File lookup failed");
  const needle = term.toLocaleLowerCase("de");
  let pending = false;
  const deadline = AbortSignal.timeout(15000);
  for (const source of recent.data) {
    if (deadline.aborted) return reply("Ich konnte gerade nicht alle Dateien prüfen. Antworte direkt auf die Ablagebestätigung, wenn du sie noch hast.");
    const doc = source.file_ref;
    if (!doc) continue;
    const access = await client.rpc("wa_file_access", { ...lease, doc });
    if (access.error) throw Error("File permission unavailable");
    if (!access.data) continue;
    const result = await client.from("documents").select("status,document_type,ocr_text,corrections_text")
      .eq("family_id", auth.family).eq("uploaded_by", auth.actor).eq("id", doc).maybeSingle();
    if (result.error) throw Error("Document unavailable");
    const file = result.data;
    if (!file || file.document_type === "credentials" || file.corrections_text || file.status === "failed") continue;
    if (!["analyzed", "confirmed"].includes(file.status)) { pending = true; continue; }
    const match = passages([{ page_number: null, ocr_markdown: file.ocr_text }], term)
      .find(line => line.text.toLocaleLowerCase("de").includes(needle));
    if (!match) continue;
    const link = await client.rpc("wa_file_edit", {
      ...lease, kind: "reference", source_key: source.event_key, reply_to: null,
      doc, path: null, mime: null, sealed: null,
    });
    if (link.error || !link.data) return reply("Ich konnte die Datei gerade nicht mehr öffnen.");
    return { ...reply("Der neueste Treffer ist „" + match.text + "“\nAntworte hier, wenn du mehr dazu wissen willst."), fileRef: doc };
  }
  return reply(pending ? "Ich lese noch Dateien ein. Versuch es gleich noch mal." :
    "In deinen WhatsApp-Dateien der letzten 24 Stunden finde ich dazu nichts. Hast du ein anderes Stichwort?");
}
