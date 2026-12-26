import "server-only";
import { berlinDay } from "@/lib/berlin-date";
import { similarDocuments } from "./document-recall";
import { passages } from "@/lib/agent/document-answer";
import type { createClient } from "@/lib/supabase/admin";
import type { Reply } from "./messages";

export function fileSearchTerm(text: string) {
  const match = /^(?:bitte )?(?:such(?:e)?|finde?|durchsuche?) (?:mir )?(?:in )?(?:(?:meinen?|den|die) )?(?:whatsapp[ -]?)?(?:dateien|dokumenten?|pdfs|bildern?) (?:nach |mit |zu )?(.+)$/iu.exec(text.trim());
  const natural = /^(?:(?:kannst du |könntest du )?mir (?:bitte )?|(?:finde?|such(?:e)?|zeig(?:e)?) (?:mir )?(?:bitte )?)(?:(?:noch ?mal|wieder) )?(?:(?:die|den|das|meine[nr]?) )?((?:rechnung|brief|vertrag|schreiben|elternbrief|bescheid|police|quittung|kassenbon|beleg|garantieschein)\b.{0,125})$/iu.exec(text.trim());
  const term = match?.[1] ?? natural?.[1].replace(/,? (?:finden|zeigen|raussuchen|heraussuchen)[?!.]*$/iu, "");
  return term?.replace(/^[„"“]+|[.“"?!]+$/gu, "").trim();
}

export function yearClue(term: string, now = new Date()) {
  const match = /^(.+?)(?:,? (?:d(?:ie|en|as) ich dir )?(?:(?:aus|von|vom|im|aus dem jahr|von vor) )?((?:19|20|21)\d{2}|letzte[msn] jahr|vorletzte[msn] jahr|(?:vor )?(?:[1-9]|zwei|drei|vier|fünf) jahren)(?: (geschickt|gesendet|hochgeladen)(?: habe)?)?)$/iu.exec(term);
  if (!match) return;
  const clue = match[2].toLowerCase();
  const current = Number(berlinDay(now).slice(0,4));
  const n = clue.replace(/^vor /,"").split(" ")[0];
  const relative = clue.startsWith("vorletzt") ? 2 : clue.startsWith("letzt") ? 1 :
    Number(n) || ["","eins","zwei","drei","vier","fünf"].indexOf(n);
  const year = /^\d{4}$/.test(clue) ? Number(clue) : current - relative;
  return { term: match[1].trim(), year, sentOnly: Boolean(match[3]) };
}

type Client = ReturnType<typeof createClient>;
type SearchJob = { id: number; lease: string; binding: string };
type Owner = { actor: string; family: string; scopes?: readonly string[] };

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
  if (term.length < 3 || term.length > 160) return reply("Nenn mir ein kurzes Stichwort aus der Datei.");
  const consent = await client.from("user_consents").select("ai_data_sharing").eq("user_id", auth.actor)
    .abortSignal(deadline).maybeSingle();
  if (consent.error) throw Error("Consent unavailable");
  if (consent.data?.ai_data_sharing !== "granted") return reply("Prüfe bitte deine KI-Einwilligung in Ordilo.");
  if (!auth.scopes?.includes("tasks.read")) return reply("Bitte erlaube in Ordilo zuerst den Familienassistenten.");
  const clue = yearClue(term);
  let allowed: string[] | undefined;
  if (clue && clue.term.length >= 3) {
    const ids = await client.rpc("wa_upload_year", {
      ...lease, target_year: clue.year, sent_only: clue.sentOnly,
    }).abortSignal(deadline);
    if (ids.error || !ids.data) throw Error("Period lookup failed");
    if (!ids.data.length) return reply("Für " + clue.year + " finde ich dazu keine Datei. Versuch es auch ohne Jahresangabe.");
    allowed = ids.data;
    term = clue.term;
  }
  const literal = await client.rpc("wa_document_matches", {
    ...lease, personal: true, needle: term, allowed: allowed ?? null, query_vector: null,
  }).abortSignal(deadline);
  if (literal.error || !literal.data) throw Error("File lookup failed");

  const needle = term.toLocaleLowerCase("de");
  for (const exact of [true, false]) {
    const hits = exact ? literal.data :
      await similarDocuments(client, job, auth.actor, term, { personal: true, allowed }, deadline);
    for (const hit of hits) {
      deadline.throwIfAborted();
      const doc = hit.document_id;
      if (!doc || !hit.excerpt || (allowed && !allowed.includes(doc))) continue;
      const match = passages([{ page_number: hit.page_no, ocr_markdown: hit.excerpt }], term)
        .find(line => !exact || line.text.toLocaleLowerCase("de").includes(needle));
      if (!match) continue;
      const link = await client.rpc("wa_open_upload", { ...lease, doc }).abortSignal(deadline);
      if (link.error || !link.data) return reply("Ich konnte die Datei gerade nicht mehr öffnen.");
      const intro = exact ? "Gefunden" : "Das könnte passen";
      const page = match.page ? " auf Seite " + match.page : "";
      return { ...reply(intro + page + " – „" + match.text + "“\nAntworte hier, wenn du mehr dazu wissen willst."), fileRef: doc };
    }
  }
  return reply(literal.data.some(hit => hit.pending) ? "Ich lese noch Dateien ein. Versuch es gleich noch mal." :
    "In deinen WhatsApp-Dateien finde ich dazu nichts. Hast du ein anderes Stichwort?");
}
