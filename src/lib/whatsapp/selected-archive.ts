import { bindingFeatureEnabled, calendarReadEnabled } from "@/lib/agent/capabilities";
import { containsTerms, uniqueDocumentLine, type FamilyDocument } from "@/lib/agent/family-document";
import { resolveSubject } from "@/lib/agent/family-path";
import { redactPII, redactSecretsForStorage } from "@/lib/ai/pii-redact";
import { cleanOcrForEmbedding } from "@/lib/ai/embeddings";
import { yearClue } from "./file-search";
import { similarDocuments } from "./document-recall";
import { loadFamily } from "./family";
import type { Config } from "./config";
import "server-only";
import { z } from "zod";
import type { createClient } from "@/lib/supabase/admin";
import { passages, sentenceBreak } from "@/lib/agent/document-answer";
import type { Reply } from "./messages";

type Client = ReturnType<typeof createClient>;
type Owner = { actor: string; family: string; scopes: readonly string[] };
type Job = { id: number; lease: string; binding: string };

type EligibleDoc = {
  id: string;
  title: string | null;
  document_type: string | null;
  ocr_text: string | null;
  corrections_text?: string | null;
  summary: string | null;
};

export type ArchiveSearchHit = {
  title: string;
  documentType: string | null;
  summary: string | null;
  facts: { label: string; value: string }[];
  passages: string[];
};

const STOP_WORDS = new Set([
  "der", "die", "das", "den", "dem", "des", "ein", "eine", "einen", "einem", "einer",
  "ist", "sind", "war", "im", "am", "an", "zu", "zum", "zur", "in", "auf", "aus", "bei",
  "mit", "von", "für", "über", "und", "oder", "wie", "wo", "wann", "was", "wer", "welche",
  "welcher", "welches", "steht", "stehen", "meine", "mein", "meinen", "unser", "unsere",
  "unserem", "unseren", "euer", "eure", "wird", "muss", "soll", "kann", "hat", "haben",
  "gibt", "es", "wir", "ich", "du", "ihr", "noch", "mal", "bitte", "dokument", "dokumente",
  "archiv", "datei", "brief",
]);

const SENSITIVE_FACT = /passwort|kennwort|zugangsdaten|\bpin\b|token|geheimcode|zugangscode/iu;

const mask = (text: string) => redactPII(redactSecretsForStorage(text)).replace(/[\p{Cf}\p{Cc}]+/gu, " ").trim();

// Optional allowlist: undefined/empty means all eligible confirmed family documents.
// An explicit non-empty value must contain valid UUIDs, otherwise archive access is disabled.
export function configuredArchiveIds(): { restricted: boolean; ids: string[]; valid: boolean } {
  const raw = process.env.ORDILO_AGENT_ARCHIVE_IDS;
  if (raw === undefined || raw.trim() === "") return { restricted: false, ids: [], valid: true };
  const parsed = z.array(z.uuid()).min(1).max(20).safeParse(raw.split(",").map(s => s.trim()));
  if (!parsed.success) return { restricted: true, ids: [], valid: false };
  return { restricted: true, ids: parsed.data, valid: true };
}

export function archiveRestricted() {
  return configuredArchiveIds().restricted;
}

export function archiveEnabled(binding: string) {
  if (!bindingFeatureEnabled(process.env.ORDILO_AGENT_ARCHIVE_BINDING, binding)) return false;
  return configuredArchiveIds().valid;
}

function docBody(doc: Pick<EligibleDoc, "ocr_text" | "corrections_text">) {
  const corrected = doc.corrections_text?.trim();
  const ocr = doc.ocr_text?.trim();
  return corrected || ocr || "";
}

function extractTerms(input: string): string[] {
  const matches = input.toLowerCase().match(/[\p{L}\d]{2,}/gu) ?? [];
  return [...new Set(matches.filter(word => !STOP_WORDS.has(word)))].slice(0, 12);
}

// Never promote an archive result to a normal WhatsApp upload or conversation reference.
// Credentials, encrypted secrets, and unconfirmed documents are strictly excluded.
async function eligibleRows(client: Client, job: Job, owner: Owner, candidateIds?: string[], latest: false | "metadata" | "summary" = false) {
  if (!archiveEnabled(job.binding) || !owner.scopes.includes("tasks.read")) return [];
  const allow = configuredArchiveIds();
  if (!allow.valid) return [];

  let filterIds: string[] | undefined;
  if (candidateIds !== undefined) {
    filterIds = allow.restricted ? candidateIds.filter(id => allow.ids.includes(id)) : candidateIds;
    if (!filterIds.length) return [];
  } else if (allow.restricted) {
    filterIds = allow.ids;
  }

  const consent = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
  if (consent.error) throw Error("Consent unavailable");
  if (!consent.data) return [];

  const projection = latest === "summary"
    ? client.from("documents").select("title,created_at,summary")
    : latest
    ? client.from("documents").select("title,created_at")
    : client.from("documents").select("id,title,document_type,ocr_text,corrections_text,summary");
  let query = projection
    .eq("family_id", owner.family)
    .eq("status", "confirmed")
    .neq("document_type", "credentials")
    .is("secret", null);

  if (filterIds) query = query.in("id", filterIds);

  const { data, error } = await query.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(latest ? 1 : 50);
  if (error) throw Error("Archive unavailable");
  return data ?? [];
}

async function eligible(client: Client, job: Job, owner: Owner, candidateIds?: string[]): Promise<EligibleDoc[]> {
  const data = await eligibleRows(client, job, owner, candidateIds);
  // Resolve only rows that passed the consent, family and allowlist checks.
  // Never fall back to stale OCR if the current evidence could not be read.
  return Promise.all(data.map(async (doc): Promise<EligibleDoc> => {
    if (!("id" in doc)) throw Error("Archive projection unavailable");
    if (doc.corrections_text?.trim() !== "Familienkorrektur") return doc;
    const corrected = await client.rpc("wa_corrected_body", { doc: doc.id });
    if (corrected.error) throw Error("Correction unavailable");
    const body = corrected.data && !SENSITIVE_FACT.test(corrected.data) ? corrected.data : null;
    return { ...doc, ocr_text: null, corrections_text: body };
  }));
}

const unavailable = "Ich konnte eure Dokumente gerade nicht prüfen. Versuch es bitte gleich noch einmal.";
const quote = (text: string) => "„" + text + "“";

export async function archiveAllowed(client: Client, job: Job, owner: Owner, id: string, text: string, member?: string) {
  if (!archiveEnabled(job.binding)) return false;
  const allow = configuredArchiveIds();
  if (allow.restricted && !allow.ids.includes(id)) return false;
  const [doc] = await eligible(client, job, owner, [id]);
  if (!doc) return false;
  if (member && (!calendarReadEnabled(job.binding) ||
      !(await linkedDocuments(client, owner, member, [id])).has(id))) return false;
  const line = text.slice(1, -1);
  const body = docBody(doc);
  if (!line || quote(line) !== text || !body) return false;
  return body.includes(line) || mask(body).includes(line);
}

async function lexicalCandidates(client: Client, family: string, query: string): Promise<Map<string, number>> {
  const scores = new Map<string, number>();
  try {
    const { data, error } = await client.rpc("lexical_search", {
      p_query: query,
      p_family_id: family,
      p_limit: 10,
    });
    if (error || !Array.isArray(data)) return scores;
    for (const row of data) {
      if (!row?.document_id) continue;
      const prev = scores.get(row.document_id) ?? 0;
      const score = typeof row.score === "number" ? row.score : 0.1;
      if (score > prev) scores.set(row.document_id, score);
    }
  } catch {
    // Lexical RPC is a recall accelerator; fall back to direct document scan.
  }
  return scores;
}

async function eligibleFacts(client: Client, family: string, docIds: string[]): Promise<Map<string, { label: string; value: string }[]>> {
  const byDoc = new Map<string, { label: string; value: string }[]>();
  if (!docIds.length) return byDoc;
  try {
    const { data, error } = await client.from("document_facts")
      .select("document_id,label,value")
      .eq("family_id", family)
      .eq("confirmed", true)
      .in("document_id", docIds)
      .limit(40);
    if (error || !Array.isArray(data)) return byDoc;
    for (const row of data) {
      if (!row?.document_id || !row.label || !row.value) continue;
      if (SENSITIVE_FACT.test(row.label) || SENSITIVE_FACT.test(row.value)) continue;
      const label = mask(row.label).slice(0, 80);
      const value = mask(row.value).slice(0, 120);
      if (!label || !value) continue;
      const list = byDoc.get(row.document_id) ?? [];
      if (list.length < 6) list.push({ label, value });
      byDoc.set(row.document_id, list);
    }
  } catch {
    // Facts are optional enrichment; ignore if unavailable.
  }
  return byDoc;
}

function rankDocument(doc: EligibleDoc, terms: string[], lexScore: number, facts: { label: string; value: string }[]): number {
  let score = lexScore * 4;
  const titleLower = (doc.title ?? "").toLowerCase();
  const summaryLower = (doc.summary ?? "").toLowerCase();
  const bodyLower = docBody(doc).toLowerCase();
  const factLower = facts.map(f => `${f.label} ${f.value}`).join(" ").toLowerCase();

  for (const term of terms) {
    if (titleLower.includes(term)) score += 3;
    if (factLower.includes(term)) score += 2.5;
    if (summaryLower.includes(term)) score += 1.5;
    if (bodyLower.includes(term)) score += 1;
  }
  return score;
}

async function archiveVectors(client: Client, job: Job, owner: Owner, query: string, period?: string[]) {
  const allow = configuredArchiveIds();
  if (!allow.valid || !archiveEnabled(job.binding) || !owner.scopes.includes("tasks.read")) return [];
  const allowed = period ? period.filter(id => !allow.restricted || allow.ids.includes(id)) :
    allow.restricted ? allow.ids : null;
  if (allowed && !allowed.length) return [];
  return similarDocuments(client, job, owner.actor, query, { personal: false, allowed });
}

function verifiedExcerpt(doc: EligibleDoc, excerpt: string | null | undefined) {
  // Corrections supersede stale OCR evidence from the vector index.
  const source = doc.corrections_text?.trim() || doc.ocr_text;
  excerpt = excerpt?.trim();
  if (!excerpt || !source) return;
  const start = source.indexOf(excerpt);
  if (start >= 0) {
    // Restore clipped boundaries only within a uniquely anchored source sentence.
    if (source.indexOf(excerpt, start + 1) >= 0) return excerpt;
    const end = start + excerpt.length;
    let left = 0;
    let right = source.length;
    for (const boundary of source.matchAll(new RegExp(sentenceBreak, sentenceBreak.flags + "g"))) {
      const after = boundary.index + boundary[0].length;
      if (after <= start) left = after;
      if (boundary.index >= end) {
        right = boundary.index;
        break;
      }
    }
    // A long lead-in must not suppress a short continuation at the other end.
    return source.slice(start - left <= 160 ? left : start, right - end <= 160 ? right : end);
  }
  if (!cleanOcrForEmbedding(source).includes(excerpt)) return;
  // Only return unchanged source lines, never join text across a removed image.
  return excerpt.split("\n").filter(line => source.includes(line)).join("\n");
}

// Rank only already filtered, masked passages. Keep adjacent context when
// possible and restore reading order without stitching separate quotes together.
function relevantPassages(body: string, query: string, terms: string[]) {
  const lines = passages([{ page_number: null, ocr_markdown: body.slice(0, 100000) }], query);
  const ranked = lines.map(({ text }, index) => {
    const lower = text.toLowerCase();
    return { index, score: terms.filter(term => lower.includes(term)).length };
  }).filter(line => line.score > 0).sort((a, b) => b.score - a.score);
  // A heading often names the topic while the next sentence gives the answer.
  const selected = new Set<number>();
  const best = ranked[0]?.index;
  if (best !== undefined && lines[best + 1]) selected.add(best + 1);
  for (const { index } of ranked) {
    if (selected.size === 4) break;
    selected.add(index);
  }
  for (const { index } of ranked) {
    for (const neighbor of [index + 1, index - 1]) {
      if (selected.size < 4 && lines[neighbor]) selected.add(neighbor);
    }
  }
  // With only semantic or title matches, retain the previous opening excerpt.
  for (let i = 0; i < lines.length && selected.size < 4; i++) selected.add(i);
  return lines.filter((_, index) => selected.has(index)).map(line => line.text);
}

function matchesAny(line: string, terms: string[]) {
  const lower = line.toLowerCase();
  return terms.some(term => lower.includes(term));
}

const DATE_OR_NUMBER = /(?<![\p{L}\p{Nd}]|\p{Nd}[./-])(?:0?[1-9]|[12]\d|3[01])\.\s?(?:0?[1-9]|1[0-2])\.\s?(?:19|20)\d{2}(?![\p{L}\p{Nd}]|[./-]\p{Nd})|\p{Nd}{4,}/gu;
const YEAR_LABEL = new RegExp("(?<!\\p{L})(?:" + [
  "\\p{L}*(?:bescheid|steuererklärung|rechnung|vertr[aä]g|zeugnis|police|bescheinigung)(?:e[sn]?|s|se)?(?: (?:für|aus|von|vom))?",
  "\\p{L}*jahr(?:e?s)?",
  "januar|februar|märz|april|mai|juni|juli|august|september|oktober|november|dezember",
  "(?:gültig|befristet|läuft|laufzeit) (?:ab|bis)(?: ende)?",
].join("|") + ") $", "iu");
const IDENTIFIER_LABEL = /(?<!\p{L})(?:pin|puk|tan|nr|id)(?!\p{L})|code|kennwort|passwort|token|nummer|kennung|zugang|geburt|(?<!\p{L})geb(?:oren)?(?!\p{L})/iu;
// The dot of an abbreviation or an ordinal does not end a sentence.
const SENTENCE_END = /[!?;]|(?<!\p{Nd}|(?<!\p{L})(?:geb|nr|st))\.\s/iu;

// Upload previews are for topic identification. Suppress numeric identifiers
// even when OCR omitted their label, including four-digit access values. Only
// a date or a year named as such stays readable.
function previewField(value: string) {
  return mask(value).replace(DATE_OR_NUMBER, (number: string, offset: number, text: string) => {
    const before = text.slice(0, offset);
    const after = text.slice(offset + number.length);
    const sentence = (before.split(SENTENCE_END).at(-1) ?? "") + after.split(SENTENCE_END)[0];
    const hidden = number.includes(".") ? number.replace(/\d{4}$/u, "[Zahl]") : "[Zahl]";
    if (IDENTIFIER_LABEL.test(sentence)) return hidden;
    if (number.includes(".")) return number;
    return /^(?:19|20)\d{2}$/u.test(number) && YEAR_LABEL.test(before) &&
      !/^(?:\p{L}|\s?\p{Nd}|[-/_:]\s?[\p{L}\p{Nd}]|\.(?:\p{L}|\s?\p{Nd}))/u.test(after) ? number : hidden;
  });
}

export async function latestFamilyDocument(client: Client, job: Job, owner: Owner, includeSummary = false) {
  const [doc] = await eligibleRows(client, job, owner, undefined, includeSummary ? "summary" : "metadata");
  if (!doc || !("created_at" in doc)) return { document: null };
  return { document: {
    uploadedAt: doc.created_at,
    ...(includeSummary && "summary" in doc ? { summary: typeof doc.summary === "string" ? previewField(doc.summary).slice(0, 260) : null } : {}),
    title: previewField(doc.title ?? "Dokument").slice(0, 120),
  } };
}

export async function searchFamilyArchive(
  client: Client,
  job: Job,
  owner: Owner,
  rawQuery: string,
): Promise<{ documents: ArchiveSearchHit[]; totalMatches: number }> {
  const query = rawQuery.trim().slice(0, 200);
  if (!query || !archiveEnabled(job.binding) || !owner.scopes.includes("tasks.read")) {
    return { documents: [], totalMatches: 0 };
  }
  const terms = extractTerms(query);
  if (!terms.length) return { documents: [], totalMatches: 0 };

  const [lexScores, similar] = await Promise.all([
    lexicalCandidates(client, owner.family, query), archiveVectors(client, job, owner, query),
  ]);
  const vectors = new Map(similar.map(hit => [hit.document_id, hit]));
  const candidateIds = [...new Set([...lexScores.keys(), ...similar.flatMap(hit => hit.document_id ?? [])])];

  // Always enforce eligible() post-filter; supplement with recent confirmed family docs
  // so titles, newly confirmed scans, and documents without embeddings are still found.
  const [lexDocs, recentDocs] = await Promise.all([
    candidateIds.length ? eligible(client, job, owner, candidateIds) : Promise.resolve([]),
    eligible(client, job, owner),
  ]);

  const merged = new Map<string, EligibleDoc>();
  for (const doc of [...lexDocs, ...recentDocs]) merged.set(doc.id, doc);
  const pool = [...merged.values()];
  if (!pool.length) return { documents: [], totalMatches: 0 };

  const factsByDoc = await eligibleFacts(client, owner.family, pool.map(d => d.id));

  const ranked = pool
    .map(doc => {
      const match = vectors.get(doc.id);
      const excerpt = verifiedExcerpt(doc, match?.excerpt);
      const facts = factsByDoc.get(doc.id) ?? [];
      const score = rankDocument(doc, terms, lexScores.get(doc.id) ?? 0, facts)
        + (excerpt ? 4 * (match?.score ?? 0) : 0);
      return { doc, facts, score, excerpt };
    })
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score);

  const hits: ArchiveSearchHit[] = [];
  for (const item of ranked.slice(0, 4)) {
    const body = docBody(item.doc);
    const extracted = relevantPassages(item.excerpt || body, query, terms);
    // A semantic hit can cover the topic but omit the actual qualification.
    // Prefer a separately verified passage for a missing query term over
    // unrelated padding. Never concatenate non-adjacent text into one quote.
    if (item.excerpt) {
      const missing = terms.filter(t => t.length >= 4 && !extracted.some(line => matchesAny(line, [t])));
      if (missing.length) {
        for (const line of relevantPassages(body, query, missing)) {
          if (!matchesAny(line, missing) || extracted.includes(line)) continue;
          if (extracted.length === 4) {
            const padding = extracted.findIndex((s, i) => i > 0 && !matchesAny(s, terms));
            if (padding < 0) break;
            extracted.splice(padding, 1);
          }
          extracted.push(line);
        }
      }
    }
    const safeSummary = item.doc.summary ? mask(item.doc.summary).slice(0, 260) : null;
    if (!extracted.length && !item.facts.length && !safeSummary) continue;
    hits.push({
      title: mask(item.doc.title ?? "Dokument").slice(0, 120) || "Dokument",
      documentType: item.doc.document_type,
      summary: safeSummary,
      facts: item.facts.slice(0, 4),
      passages: extracted,
    });
  }

  return { documents: hits, totalMatches: ranked.length };
}

export async function archiveSearch(client: Client, job: Job, owner: Owner, input: string): Promise<Reply | undefined> {
  const match = /^(?:suche? (?:in meinem |in unserem |im )?archiv nach |archiv[,:] )(.{1,160})$/iu.exec(input);
  const shared = /^(?:haben wir (?:noch )?(?:die |den |das )?|(?:wo ist|hast du noch|zeig mir) unser(?:e[nr]?)? )(?:(?:alte[nr]?|damalige[nr]?) )?((?:rechnung|mietvertrag|vertrag|police|bescheid|steuerbescheid|zeugnis|urkunde|kaufvertrag|brief|elternbrief|beleg|quittung|schulbrief|dokument|pdf)\b.{0,125})$/iu.exec(input);
  if (!match && (!shared || /(?:bezahlt|überwiesen|unterschrieben|gekündigt|erledigt|gelöscht|abgeschickt|bekommen|eingereicht|erhalten|verschickt|beantragt)/iu.test(input))) return;
  const raw = (match?.[1] ?? shared?.[1] ?? "").trim().replace(/[?!.]+$/u, "");
  const reply = (text: string) => ({ private: true, fileSearch: true, text });
  if (!archiveEnabled(job.binding)) return reply("Dein Archiv ist für diesen Chat gesperrt.");
  if (!owner.scopes.includes("tasks.read")) return reply("Bitte prüfe deine Freigaben in Ordilo.");
  const clue = yearClue(raw);
  const query = clue?.term ?? raw;
  const terms = extractTerms(query);
  if (!terms.length && (shared || clue) && query.length >= 3) terms.push(query.toLowerCase());
  if (!terms.length) return reply("Nenn mir ein Stichwort aus dem Dokument.");

  let period: string[] | undefined;
  if (clue) {
    const allow = configuredArchiveIds();
    const found = await client.rpc("wa_archive_year", {
      job: job.id, claim: job.lease, target_year: clue.year, sent_only: clue.sentOnly,
      allowed: allow.restricted ? allow.ids : null,
    });
    if (found.error || !found.data) return reply("Ich konnte das Jahr gerade nicht prüfen.");
    if (!found.data.length) return reply("Für " + clue.year + " finde ich dazu kein freigegebenes Dokument.");
    period = found.data;
  }
  const inPeriod = (id: string) => !period || period.includes(id);
  const lexScores = await lexicalCandidates(client, owner.family, query);
  const lexIds = [...lexScores.keys()].filter(inPeriod);
  const found = await Promise.all([
    lexIds.length ? eligible(client, job, owner, lexIds) : Promise.resolve([]),
    eligible(client, job, owner, period?.slice(0, 50)),
  ]).catch(() => undefined);
  if (!found) return reply(unavailable);
  const [lexDocs, recentDocs] = found;
  const merged = new Map<string, EligibleDoc>();
  for (const doc of [...lexDocs, ...recentDocs]) merged.set(doc.id, doc);

  for (const doc of merged.values()) {
    if (!inPeriod(doc.id)) continue;
    const body = docBody(doc);
    if (!body) continue;
    const choices = passages([{ page_number: null, ocr_markdown: body.slice(0, 100000) }], query);
    const hit = choices.find(line =>
      terms.every(word => line.text.toLowerCase().match(/[\p{L}\d]+/gu)?.includes(word)) &&
      (body.includes(line.text) || mask(body).includes(line.text)),
    );
    if (hit) return { ...reply(quote(hit.text)), archiveDoc: doc.id };
  }
  const similar = await archiveVectors(client, job, owner, query, period);
  if (similar.length) {
    const docs = await eligible(client, job, owner, similar.flatMap(hit => hit.document_id ?? [])).catch(() => undefined);
    if (!docs) return reply(unavailable);
    for (const hit of similar) {
      const doc = docs.find(item => item.id === hit.document_id);
      if (!doc || !inPeriod(doc.id)) continue;
      const body = verifiedExcerpt(doc, hit.excerpt);
      if (!body) continue;
      const line = passages([{ page_number: null, ocr_markdown: body }], query)
        .find(item => body.includes(item.text) || mask(body).includes(item.text));
      if (line) return { ...reply(quote(line.text)), archiveDoc: doc.id };
    }
  }
  return reply("In den freigegebenen Dokumenten finde ich dazu keine eindeutige Stelle. Hast du ein anderes Stichwort?");
}

// A calendar link establishes relevance, never a new right to read a document.
async function linkedDocuments(client: Client, owner: Owner, member: string, ids?: string[]) {
  const linked = new Set<string>();
  let query = client.from("calendar_events")
    .select("id,document_id,responsible_member_id")
    .eq("family_id", owner.family)
    .not("document_id", "is", null);
  if (ids) {
    if (!ids.length) return linked;
    query = query.in("document_id", ids);
  }
  const events = await query.limit(101);
  if (events.error || events.data.length > 100) throw Error("Calendar links unavailable");
  if (!events.data.length) return linked;
  const attendees = await client.from("calendar_event_attendees").select("event_id")
    .eq("family_member_id", member).in("event_id", events.data.map(e => e.id));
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
  const allow = configuredArchiveIds();
  if (!archiveEnabled(job.binding) || !calendarReadEnabled(job.binding) ||
      !owner.scopes.includes("tasks.read") || !containsTerms(current, query.terms)) return missing;
  const consent = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
  if (consent.error) return { private: true, text: unavailable };
  if (!consent.data) return missing;
  const family = await loadFamily(client, config, job.binding, to, owner);
  const member = family && resolveSubject(family.graph, query, current);
  if (!family || !member) return { private: true, text: "Für wen soll ich in den Unterlagen nachsehen?" };
  const links = await linkedDocuments(client, owner, member.id, allow.restricted ? allow.ids : undefined);
  const docs = await eligible(client, job, owner, [...links]).catch(() => undefined);
  if (!docs) return { private: true, text: unavailable };
  const hit = uniqueDocumentLine(docs.map(d => ({ id: d.id, ocr_text: docBody(d) })), query.terms);
  if (!hit || hit.text.length > 550) return missing;
  const lines = passages([{ page_number: null, ocr_markdown: hit.text }], query.terms.join(" "));
  if (lines.length !== 1 || lines[0].text !== hit.text) return missing;
  return { private: true, conversational: true, fileSearch: true, calendarRead: true,
    archiveMember: member.id, archiveDoc: hit.id, text: quote(hit.text),
    familyRevision: family.revision, memoryRevision: consent.data.revision ?? undefined,
    contextRevision: (consent.data.context_revision !== undefined ? consent.data.context_revision : consent.data.revision) ?? undefined };
}
