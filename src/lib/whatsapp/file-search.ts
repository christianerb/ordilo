import "server-only";
import { redactPII, redactSecretsForStorage } from "@/lib/ai/pii-redact";
import { berlinDay } from "@/lib/berlin-date";
import { similarDocuments } from "./document-recall";
import { passages } from "@/lib/agent/document-answer";
import type { createClient } from "@/lib/supabase/admin";
import { readContext } from "./context";
import type { Config } from "./config";
import type { Inbound, Reply } from "./messages";

export function fileSearchTerm(text: string) {
  const match = /^(?:bitte )?(?:such(?:e)?|finde?|durchsuche?) (?:mir )?(?:in )?(?:(?:meinen?|den|die) )?(?:whatsapp[ -]?)?(?:dateien|dokumenten?|pdfs|bildern?) (?:nach |mit |zu )?(.+)$/iu.exec(text.trim());
  const term = match?.[1] ?? rememberedUpload(text);
  return term?.replace(/^[„"“]+|[.“"?!]+$/gu, "").trim();
}

// Only definite retrieval requests. Leave questions about payments, tasks
// and calendar changes to their respective handlers.
function rememberedUpload(text: string) {
  const clean = text.trim().normalize("NFC").replace(/[.?!]+$/u, "").replace(/\s+/gu, " ");
  const request = /^(?:bitte )?(?:(?:kannst du |könntest du )?mir |(?:finde?|such(?:e)?|zeig(?:e)?) (?:mir )?|hast du (?:vielleicht )?noch |wo (?:ist|finde ich) |ich suche |ich brauche |weißt du noch,? wo (?:die|der|das) )/iu.exec(clean);
  if (!request) return;
  const what = clean.slice(request[0].length).trim()
    .replace(/^(?:(?:bitte|noch ?mal|mal|wieder|irgendwo|doch|noch) ){1,4}/iu, "")
    .replace(/^(?:(?:die|den|der|das|meine[nr]?|unsere[nr]?|diese[nr]?) )?(?:(?:alte[nr]?|damalige[nr]?) )?/iu, "")
    .replace(/,? (?:bitte )?(?:finden|zeigen|raussuchen|heraussuchen|ist|liegt|abgelegt ist)$/iu, "");
  if (!/^(?:rechnung|brief|vertrag|schreiben|elternbrief|bescheid|police|quittung|kassenbon|beleg|garantieschein|mietvertrag|kaufvertrag|versicherungsvertrag|kosten(?:voranschlag|bescheid)|steuerbescheid|schulbrief|zeugnis|urkunde|nachweis|bescheinigung|anmeldung|einladung|dokument|pdf|foto|datei)\b.{0,125}$/iu.test(what)) return;
  if (/(?<![\p{L}\p{N}])(?:bezahlt|überwiesen|überweisen|bezahlen|kündigen|gekündigt|weiterleiten|verschicken|verschickt|löschen|gelöscht|erledigt|erinnern|eingetragen|unterschrieben|unterschreiben|gespeichert|abschicken|einreichen|begleichen|überprüfen|ändern|weitergeleitet an)(?![\p{L}\p{N}])/iu.test(what)) return;
  return what;
}

export function yearClue(term: string, now = new Date()) {
  const match = /^(.+?)(?:,? (?:d(?:ie|en|as) ich dir )?(?:(?:aus dem jahr|aus|von|vom|im) )?((?:19|20|21)\d{2}|(?:vor)?letzte[msn] jahr|vor einem jahr|(?:vor )?(?:[1-9]|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn) jahren)(?: (geschickt|gesendet|hochgeladen|weitergeleitet)(?: habe| hab)?)?)$/iu.exec(term);
  if (!match) return;
  const clue = match[2].toLowerCase();
  const current = Number(berlinDay(now).slice(0,4));
  const n = clue.replace(/^vor /,"").split(" ")[0];
  const relative = clue.startsWith("vorletzt") ? 2 : clue.startsWith("letzt") ? 1 :
    Number(n) || ["","einem","zwei","drei","vier","fünf","sechs","sieben","acht","neun","zehn"].indexOf(n);
  const year = /^\d{4}$/.test(clue) ? Number(clue) : current - relative;
  return { term: match[1].trim(), year, sentOnly: Boolean(match[3]) };
}

type Client = ReturnType<typeof createClient>;
type SearchJob = { id: number; lease: string; binding: string };
type Owner = { actor: string; family: string; scopes?: readonly string[] };

const reply = (text: string) => ({ private: true, text, fileSearch: true });

export async function filePassages(client: Client, doc: string, fallback: string | null, text: string, signal: AbortSignal, localPlan = false) {
  const pages = await client.from("document_pages").select("page_number,ocr_markdown")
    .eq("document_id", doc).order("page_number").limit(localPlan ? 101 : 100).abortSignal(signal);
  if (pages.error) throw Error("Cannot read pages");
  // Use the full OCR fallback beyond the page cap. A partial set of
  // dates cannot prove uniqueness or rule out a later cancellation.
  if (localPlan && pages.data.length > 100 && !fallback) return [];
  const selected = pages.data.length && pages.data.length <= 100 ? pages.data
    : [{ page_number: null, ocr_markdown: fallback }];
  return passages(selected, text, localPlan);
}

type Query = NonNullable<NonNullable<Reply["refs"]>["fileQuery"]>;

export function refineQuery(query: Query, text: string): Query | undefined {
  const clean = text.trim().replace(/[.?!]+$/u,"").replace(/^(?:nein|nee)[, ]+/iu,"");
  if (/^(?:(?:die|den|das) (?:andere[n]?|nächste[n]?)|nächster treffer|weiterer treffer|noch ein treffer)$/iu.test(clean))
    return query;
  const previous = yearClue(query.term);
  const base = previous?.term ?? query.term;
  const value = clean.replace(/^(?:(?:ich meinte |ich meine )?(?:die|den|das) )/iu,"");
  const time = yearClue("Datei " + value);
  if (time?.term === "Datei") return { term:base + " " + value, seen:[] };
  const detail = /^(?:von (?:der|dem)|für|vom|mit|zum thema) ([\p{L}][\p{L} -]{2,46})$/iu.exec(value);
  if (detail && !/\b(?:erinnere|lösch|privat|passwort|zugang|pin|token|stopp|speichern|merken|code)/iu.test(detail[1])) {
    const suffix = previous ? query.term.slice(base.length) : "";
    const term = base + " " + detail[1] + suffix;
    if (term.length <= 160) return { term, seen:[] };
  }
}

export async function refineFiles(client: Client, config: Config, job: SearchJob, auth: Owner, msg: Inbound) {
  if (msg.command !== "text" || msg.context || msg.run || msg.forwarded || msg.afterFile || msg.part ||
    !auth.scopes?.includes("tasks.read") || !refineQuery({ term: "Datei",seen:[] }, msg.text)) return;
  const { data,error } = await client.rpc("wa_agent_context",{ job:job.id,claim:job.lease });
  if (error || !data) return;
  const prior = readContext(config,job.binding,{ ...auth,scopes:[...auth.scopes] },data)?.fileQuery;
  const query = prior && refineQuery(prior,msg.text);
  if (query) return searchFiles(client,job,auth,query.term,query.seen);
}

export async function searchFiles(client: Client, job: SearchJob, auth: Owner, term: string, seen: string[] = []): Promise<Reply> {
  const deadline = AbortSignal.timeout(15000);
  try {
    if (seen.length >= 20) return reply("Grenze die Suche mit einem Stichwort oder Jahr ein.");
    const result = await lookup(client, job, auth, term, deadline, seen);
    if (term.length >= 3 && term.length <= 160 && auth.scopes?.includes("tasks.read") &&
        !/passwort|kennwort|zugangsdaten|\bpin\b|token|geheimcode|https?:|@|\d{5,}/iu.test(term)) {
      if (result.fileRef) result.text += " Oder schreib „Nächster Treffer“.";
      result.refs = { visible:[], more:false, filter:{ match:null, from:null, through:null },
        fileQuery:{ term,seen:result.fileRef ? [...seen,result.fileRef] : seen } };
    }
    return result;
  } catch {
    console.warn("whatsapp.search_failed", { timeout: deadline.aborted });
    return reply("Ich konnte gerade nicht alle Dateien prüfen. Antworte direkt auf die Ablagebestätigung, wenn du sie noch hast.");
  }
}

async function lookup(client: Client, job: SearchJob, auth: Owner, term: string, deadline: AbortSignal, seen: string[]): Promise<Reply> {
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
  const literal = await client.rpc("wa_upload_matches", {
    ...lease, seen, needle: term, allowed: allowed ?? null, query_vector: null,
  }).abortSignal(deadline);
  if (literal.error || !literal.data) throw Error("File lookup failed");

  const needle = term.toLocaleLowerCase("de");
  for (const exact of [true, false]) {
    const hits = exact ? literal.data :
      await similarDocuments(client, job, auth.actor, term, { personal: true, allowed, seen }, deadline);
    for (const hit of hits) {
      deadline.throwIfAborted();
      const doc = hit.document_id;
      if (!doc || seen.includes(doc) || (allowed && !allowed.includes(doc))) continue;
      const title = safeTitle(hit.source_title);
      const titleMatch = exact && title?.toLocaleLowerCase("de").includes(needle);
      const match = passages([{ page_number: hit.page_no, ocr_markdown: hit.excerpt }], term)
        .find(line => !exact || line.text.toLocaleLowerCase("de").includes(needle));
      if (!match && !titleMatch) continue;
      const link = await client.rpc("wa_open_upload", { ...lease, doc }).abortSignal(deadline);
      if (link.error || !link.data) return reply("Ich konnte die Datei gerade nicht mehr öffnen.");
      const intro = exact ? "Gefunden" : "Das könnte passen";
      const page = match?.page ? " auf Seite " + match.page : "";
      const date = hit.uploaded_at && berlinDay(new Date(hit.uploaded_at)).split("-").reverse().join(".");
      const source = [title, date && "abgelegt am " + date].filter(Boolean).join(" · ");
      const lines = [
        intro + page + (source ? " – " + source : ""),
        match && "„" + match.text + "“",
        "In Ordilo öffnen https://ordilo.de/dokumente?doc=" + encodeURIComponent(doc),
        "Frag mich nach Details.",
      ];
      return { ...reply(lines.filter(Boolean).join("\n")), fileRef: doc };
    }
  }
  if (seen.length) return reply("Ich finde keinen weiteren passenden Treffer. Hast du noch ein Stichwort oder ein Jahr?");
  return reply(literal.data.some(hit => hit.pending) ? "Ich lese noch Dateien ein. Versuch es gleich noch mal." :
    "In deinen WhatsApp-Dateien finde ich dazu nichts. Hast du ein anderes Stichwort?");
}


// The link points at an authenticated app route, never at the storage object.
// Titles are untrusted metadata and must not introduce a second link.
function safeTitle(raw?: string | null) {
  if (!raw) return;
  const title = redactPII(redactSecretsForStorage(raw)).replace(/[\p{Cf}\p{Cc}]/gu, " ").trim();
  if (!title || /[.@:/\\]|passwort|kennwort|zugang|\bpin\b|token|geheimcode/iu.test(title)) return;
  return title.slice(0, 100);
}
