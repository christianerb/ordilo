import { calendarReadEnabled } from "@/lib/agent/capabilities";
import { containsTerms, uniqueDocumentLine, type FamilyDocument } from "@/lib/agent/family-document";
import { resolveSubject } from "@/lib/agent/family-path";
import { loadFamily } from "./family";
import type { Config } from "./config";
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

export async function archiveAllowed(client: Client, job: Job, owner: Owner, id: string, text: string, member?: string) {
  if (!selected(job.binding).includes(id)) return false;
  const [doc] = await eligible(client,job,owner,[id]);
  if (member && (!doc || !calendarReadEnabled(job.binding) ||
      !(await linkedDocuments(client,owner,member,[id])).has(id))) return false;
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

// A calendar link establishes relevance, never a new right to read a document.
async function linkedDocuments(client: Client, owner: Owner, member: string, ids: string[]) {
  const linked = new Set<string>();
  if (!ids.length) return linked;
  const events = await client.from("calendar_events").select("id,document_id,responsible_member_id")
    .eq("family_id",owner.family).in("document_id",ids).limit(101);
  if (events.error || events.data.length > 100) throw Error("Calendar links unavailable");
  if (!events.data.length) return linked;
  const attendees = await client.from("calendar_event_attendees").select("event_id")
    .eq("family_member_id",member).in("event_id",events.data.map(e => e.id));
  if (attendees.error) throw Error("Attendance unavailable");
  const attending = new Set(attendees.data.map(a => a.event_id));
  for (const event of events.data) {
    if (event.document_id && (event.responsible_member_id === member || attending.has(event.id))) linked.add(event.document_id);
  }
  return linked;
}

export async function memberSearch(client: Client, config: Config, job: Job, owner: Owner, to: string,
  current: string, query: FamilyDocument): Promise<Reply> {
  const missing = { private: true, text: "Ich finde keine eindeutige Stelle in den freigegebenen Terminunterlagen. Welches Dokument meinst du?" };
  const ids = selected(job.binding);
  if (!ids.length || !calendarReadEnabled(job.binding) ||
      !owner.scopes.includes("tasks.read") || !containsTerms(current,query.terms)) return missing;
  const consent = await client.rpc("wa_memory_read",{ job: job.id, claim: job.lease });
  if (consent.error || !consent.data) return missing;
  const family = await loadFamily(client,config,job.binding,to,owner);
  const member = family && resolveSubject(family.graph,query,current);
  if (!family || !member) return { private: true, text: "Für wen soll ich in den Unterlagen nachsehen?" };
  const links = await linkedDocuments(client,owner,member.id,ids);
  const docs = await eligible(client,job,owner,[...links]);
  const hit = uniqueDocumentLine(docs,query.terms);
  if (!hit || hit.text.length > 550) return missing;
  const lines = passages([{ page_number:null,ocr_markdown:hit.text }],query.terms.join(" "));
  if (lines.length !== 1 || lines[0].text !== hit.text) return missing;
  return { private: true, conversational: true, fileSearch: true, calendarRead: true,
    archiveMember: member.id, archiveDoc: hit.id, text: quote(hit.text),
    familyRevision: family.revision, memoryRevision: consent.data.revision ?? undefined,
    contextRevision: (consent.data.context_revision !== undefined ? consent.data.context_revision : consent.data.revision) ?? undefined };
}
