import "server-only";
import { z } from "zod";
import type { createClient } from "@/lib/supabase/admin";
import { passages } from "@/lib/agent/document-answer";
import type { Reply } from "./messages";

type Client = ReturnType<typeof createClient>;
type Owner = { actor: string; family: string; scopes: readonly string[] };
type Job = { id: number; lease: string; binding: string };

function selected(binding: string) {
  if (process.env.ORDILO_AGENT_ARCHIVE_BINDING !== binding) return [];
  return z.array(z.uuid()).max(20).safeParse(process.env.ORDILO_AGENT_ARCHIVE_IDS?.split(",")).data ?? [];
}

export function archiveEnabled(binding: string) {
  return selected(binding).length > 0;
}

// Never promote an archive result to a normal WhatsApp upload or conversation reference.
async function eligible(client: Client, job: Job, owner: Owner, ids: string[]) {
  if (!ids.length || !owner.scopes.includes("tasks.read")) return [];
  const consent = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
  if (consent.error || !consent.data) return [];
  const { data,error } = await client.from("documents").select("id,ocr_text")
    .eq("family_id",owner.family).eq("uploaded_by",owner.actor).in("id",ids)
    .eq("status","confirmed").neq("document_type","credentials").is("secret",null)
    .is("corrections_text",null).order("created_at",{ ascending: false }).limit(20);
  if (error) throw Error("Archive unavailable");
  return data;
}

const quote = (text: string) => "„"+text+"“";

export async function archiveAllowed(client: Client, job: Job, owner: Owner, id: string, text: string) {
  if (!selected(job.binding).includes(id)) return false;
  const [doc] = await eligible(client,job,owner,[id]);
  const line = text.slice(1,-1);
  return !!line && quote(line) === text && !!doc?.ocr_text && doc.ocr_text.includes(line);
}

export async function archiveSearch(client: Client, job: Job, owner: Owner, input: string): Promise<Reply | undefined> {
  const match = /^(?:suche? (?:in meinem |im )?archiv nach |archiv[,:] )(.{1,160})$/iu.exec(input);
  if (!match) return;
  const reply = (text: string) => ({ private: true, fileSearch: true, text });
  const ids = selected(job.binding);
  if (!ids.length) return reply("Dein Archiv ist für diesen Chat gesperrt.");
  const terms = match[1].toLowerCase().match(/[\p{L}\d]+/gu)?.filter(word => !["der","die","das","ist","im","am","zu","in","wie","wo","wann","steht","meine","mein","über","welche","wird","muss","soll"].includes(word));
  if (!terms?.length) return reply("Nenn mir ein Stichwort aus dem Dokument.");
  const docs = await eligible(client,job,owner,ids);
  for (const doc of docs) {
    if (!doc.ocr_text) continue;
    const choices = passages([{ page_number: null, ocr_markdown: doc.ocr_text.slice(0,100000) }],match[1]);
    const hit = choices.find(line => terms.every(word => line.text.toLowerCase().match(/[\p{L}\d]+/gu)?.includes(word)) && doc.ocr_text?.includes(line.text));
    if (hit) return { ...reply(quote(hit.text)), archiveDoc: doc.id };
  }
  return reply("In den freigegebenen Texten finde ich dazu keine eindeutige Stelle. Hast du ein anderes Stichwort?");
}
