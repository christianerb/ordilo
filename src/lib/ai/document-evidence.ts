import { z } from "zod";
import { citedFollowUp } from "./document-intent";
import { isTravelTicket } from "./document-type";
import type { ChatSource } from "@ordilo/chat-contract";
import { redactPII } from "./pii-redact";
import { findMentionedMembers, matchesPersonName } from "@/lib/schemas/search";

type Client = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export interface DocumentEvidence {
  documentId: string;
  title: string | null;
  page: number | null;
  text: string;
  hasOriginal?: boolean;
  /** A summary can flag an ambiguous scan, never supply a quote. */
  matchingSummaryDate?: string;
  dateDiscrepancy?: { scanned: string; summary: string };
}

export function normalizeEvidence(text: string): string {
  return text.normalize("NFKC").toLocaleLowerCase("de-DE")
    .replace(/\u00ad/g, "").replace(/\s+/g, " ").trim();
}

/** Quotes are checked against what the family reads, not the OCR markup:
 * the model may copy the Markdown page or its readable excerpt, and may
 * type a plain hyphen or straight quotes for the typographic ones. */
export function comparableEvidence(text: string): string {
  return normalizeEvidence(readableQuote(text)
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u201c\u201d\u201e\u00ab\u00bb]/g, "\"")
    .replace(/[\u2018\u2019\u201a\u2039\u203a]/g, "'"));
}

function comparableLink(value: string): string {
  return value.trim().toLocaleLowerCase("de-DE")
    .replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
}

/** `[label](destination "title")` with balanced parentheses in the
 * destination. Returns the index after the closing parenthesis. */
function parseMarkdownLink(text: string, start: number): { label: string; destination: string; end: number } | null {
  const labelEnd = text.indexOf("](", start);
  if (labelEnd < 0 || /[\n[]/.test(text.slice(start + 1, labelEnd))) return null;
  let index = labelEnd + 2;
  let depth = 0;
  const destinationStart = index;
  while (index < text.length && !/\s/.test(text[index])) {
    if (text[index] === "(") depth += 1;
    else if (text[index] === ")") {
      if (depth === 0) break;
      depth -= 1;
    }
    index += 1;
  }
  const destination = text.slice(destinationStart, index);
  const title = /^\s+(?:"[^"\n]*"|'[^'\n]*')\s*/.exec(text.slice(index));
  if (title) index += title[0].length;
  if (text[index] !== ")" || !destination) return null;
  return { label: text.slice(start + 1, labelEnd), destination, end: index + 1 };
}

/** The link text stays; the destination too, unless the label already is
 * the printed address. Private destinations must remain in the stored
 * excerpt, which later turns use to keep them out of public web search. */
function readableLinks(text: string): string {
  let result = "";
  let index = 0;
  while (index < text.length) {
    const open = text.indexOf("[", index);
    if (open < 0) break;
    const link = parseMarkdownLink(text, open);
    if (!link) {
      result += text.slice(index, open + 1);
      index = open + 1;
      continue;
    }
    const image = open > index && text[open - 1] === "!";
    result += text.slice(index, image ? open - 1 : open);
    const label = link.label.trim();
    result += !label || comparableLink(label) === comparableLink(link.destination)
      ? label || link.destination
      : `${label} (${link.destination})`;
    index = link.end;
  }
  return result + text.slice(index);
}

/**
 * OCR returns page text as Markdown, and verified quotes are copied from it
 * verbatim. Families read the quote as a passage of their letter, so the
 * markup (bold, links, headings, line-break tags) is removed for display.
 */
export function readableQuote(text: string): string {
  return readableLinks(text.replace(/<br\s*\/?>/gi, " "))
    .replace(/(^|[^*\p{L}\p{N}])\*\*(?=[^\s*])(.+?)(?<=[^\s*])\*\*(?![*\p{L}\p{N}])/gu, "$1$2")
    .replace(/(^|[^\p{L}\p{N}_])__(?!\s)(.+?)__(?![\p{L}\p{N}_])/gu, "$1$2")
    .replace(/(^|[^\p{L}\p{N}_])_(?=[^\s_])([^_\n]+?)(?<=[^\s_])_(?![\p{L}\p{N}_])/gu, "$1$2")
    .replace(/(^|[^\w*])\*(?!\s)([^*\n]+?)\*(?![\w*])/g, "$1$2")
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/** Keep passages, not one representative fact per document. */
export function selectEvidenceWindow(text: string, query: string, limit = 8_000): string {
  if (text.length <= limit) return text;
  const words = normalizeEvidence(query).match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  const sections = text.split(/\n\s*\n/);
  if (sections.length < 2) {
    const lower = normalizeEvidence(text);
    const match = words.map((word) => lower.indexOf(word)).find((index) => index >= 0) ?? 0;
    return text.slice(Math.max(0, match - 600), Math.max(0, match - 600) + limit);
  }
  const ranked = sections.map((section, index) => ({
    index,
    score: words.reduce((score, word) => score + Number(normalizeEvidence(section).includes(word)), 0),
  })).sort((a, b) => b.score - a.score || a.index - b.index);
  const selected = new Set<number>();
  let size = 0;
  for (const { index } of ranked) {
    for (const candidate of [index, index - 1, index + 1]) {
      if (candidate < 0 || candidate >= sections.length || selected.has(candidate)) continue;
      if (size + sections[candidate].length > limit && selected.size > 0) continue;
      selected.add(candidate);
      size += sections[candidate].length;
    }
    if (size >= limit) break;
  }
  return [...selected].sort((a, b) => a - b).map((index) => sections[index]).join("\n\n[…]\n\n").slice(0, limit);
}

/** A misclassified travel ticket may expose only its strict validity line.
 * Keep arbitrary credential content out of the model, including adjacent lines.
 */
export function ticketValidityEvidence(title: string | null, text: string): string {
  if (!/\b(?:deutschlandticket|ticket|fahrkarte)\b/i.test(title ?? "")) return "";
  const date = "\\d{1,2}\\.\\d{1,2}\\.\\d{4}";
  const validity = new RegExp(`^gültig(?:keit)?\\s*(?::|vom|ab|bis)?\\s*${date}(?:\\s*(?:bis|–|-)\\s*${date})?\\.?$`, "i");
  return text.split("\n").filter((line) => validity.test(line.replace(/\*/g, "").trim())).join("\n");
}

/** Confirm the family and document before reading child rows. */
export async function readDocumentEvidence(
  client: Client, familyId: string, documentId: string, query: string, page?: number,
): Promise<DocumentEvidence[]> {
  const { data: doc, error } = await client.from("documents")
    .select("id, title, ocr_text, document_type, source, file_url, corrections_text, summary, page_count")
    .eq("id", documentId).eq("family_id", familyId).eq("status", "confirmed").maybeSingle();
  if (error || !doc) return [];
  if (doc.document_type === "credentials" && !/\b(?:deutschlandticket|ticket|fahrkarte)\b/i.test(doc.title ?? "")) return [];
  const misclassifiedTravel = doc.source !== "manual" && isTravelTicket(doc.ocr_text ?? "");
  const safeText = (text: string) => doc.document_type === "credentials" && !misclassifiedTravel
    ? ticketValidityEvidence(doc.title, text) : text;
  // A hand-written note is often a title and a bare value ("Code
  // Stromzähler" / "8341"). The title is the family's own words (analysis
  // never rewrites it), and without it the value alone is too short to
  // quote, so the note could be found but never answered from.
  const noteTitle = doc.source === "manual" && doc.document_type !== "credentials" ? doc.title?.trim() ?? "" : "";
  const withNoteTitle = (text: string) => noteTitle && !normalizeEvidence(text).startsWith(normalizeEvidence(noteTitle))
    ? `${noteTitle}\n${text}` : text;
  let pagesQuery = client.from("document_pages").select("page_number, ocr_markdown")
    .eq("document_id", documentId).order("page_number", { ascending: true });
  if (page !== undefined) pagesQuery = pagesQuery.eq("page_number", page);
  const { data: pages, error: pagesError } = await pagesQuery.limit(100);
  if (pagesError) throw new Error("Die Dokumentseiten konnten nicht gelesen werden.");
  const correctionResult = doc.corrections_text && doc.document_type !== "credentials"
    ? await client.rpc("document_correction_evidence", { p_document_id: doc.id }) : null;
  if (correctionResult?.error) throw new Error("Die Familienkorrektur konnte nicht gelesen werden.");
  const corrections: DocumentEvidence[] = correctionResult?.data ? [{
    documentId: doc.id, title: `Familienkorrektur: ${doc.title ?? "Dokument"}`,
    page: null, hasOriginal: false,
    text: redactPII(selectEvidenceWindow(correctionResult.data, query)),
  }] : [];
  const words = normalizeEvidence(query).match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  const readable = (pages ?? []).map((row) => ({ ...row, ocr_markdown: safeText(row.ocr_markdown ?? "") })).filter((row) => row.ocr_markdown.trim());
  // Compare only single-date documents. An annual contract may have both
  // dates on different pages, and a requested page is not the whole file.
  const comparison = doc.document_type !== "credentials" && doc.source !== "manual"
    && (doc.page_count === 1 || (page === undefined && doc.page_count == null))
    && (pages?.length ?? 0) <= 1
    ? compareSingleDates(readable[0]?.ocr_markdown || doc.ocr_text || "", doc.summary ?? "")
    : null;
  const caution = !comparison ? {} : comparison.scanned === comparison.summary
    ? { matchingSummaryDate: comparison.scanned }
    : { dateDiscrepancy: comparison };
  const selected = readable.map((row) => ({ row, score: words.reduce((score, word) =>
    score + Number(normalizeEvidence(row.ocr_markdown!).includes(word)), 0) }))
    .sort((a, b) => b.score - a.score || a.row.page_number - b.row.page_number).slice(0, 4);
  // The title is added after the window is chosen: a query word in the
  // title would otherwise pin a long note's window to its first lines.
  if (selected.length) return [...corrections, ...selected.map(({ row }) => {
    const window = selectEvidenceWindow(row.ocr_markdown!, query);
    return {
      ...caution, documentId: doc.id, title: doc.title, page: row.page_number, hasOriginal: Boolean(doc.file_url),
      text: redactPII(row.page_number === 1 ? withNoteTitle(window) : window),
    };
  })];
  // A legacy combined OCR field has no trustworthy page attribution.
  if (page !== undefined || !safeText(doc.ocr_text ?? "").trim()) return corrections;
  return [...corrections, { ...caution, documentId: doc.id, title: doc.title, page: null, hasOriginal: Boolean(doc.file_url),
    text: redactPII(withNoteTitle(selectEvidenceWindow(safeText(doc.ocr_text!), query))) }];
}

const months = ["januar", "februar", "märz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"];
export function normalizeFactText(text: string): string {
  return normalizeEvidence(text)
    .replace(/(\d{1,2}\.)\s*(jan|feb|mär|mrz|apr|jun|jul|aug|sept?|okt|nov|dez)\.?\s+(?=\d{4}\b)/gu,
      (_, day, abbreviation: string) => {
        const prefix = abbreviation === "mrz" ? "mär" : abbreviation.slice(0, 3);
        return `${day} ${months.find(month => month.startsWith(prefix))} `;
      })
    .replace(/(\d{4})-(\d{2})-(\d{2})/g, (_, year, month, day) => `${Number(day)}.${Number(month)}.${year}`)
    .replace(/(\d{1,2})\.\s*(januar|februar|märz|april|mai|juni|juli|august|september|oktober|november|dezember)\s+(\d{4})/g,
      (_, day, month, year) => `${Number(day)}.${months.indexOf(month) + 1}.${year}`)
    .replace(/\b(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\b/g, (_, day, month, year) => `${Number(day)}.${Number(month)}.${year}`);
}

function dateIsUncertain(text: string): boolean {
  // Ignore uncertainty scoped explicitly to another field. Keep ambiguous
  // warnings, including a standalone note about an illegible year.
  const relevant = text.replace(/(?:^|[.\n;])\s*(?:die |der )?(?:unterschrift|name|adresse|telefonnummer)\s*:?\s*(?:ist )?(?:unleserlich|unlesbar|nicht lesbar|unklar)(?=[.\n;]|$)/giu, " ");
  return /unleserlich|unlesbar|nicht (?:mehr |sicher |gut )?(?:lesbar|erkennbar|entzifferbar)|unklar|unsicher|fraglich/iu.test(relevant);
}

function compareSingleDates(page: string, summary: string) {
  const soleDate = (text: string) => {
    const normalized = normalizeFactText(text);
    const fullDate = /\b\d{1,2}\.\d{1,2}\.\d{4}\b/gu;
    // A standalone year can be the requested stamp even when the only
    // complete date is the issue date. Leave ambiguous cases to retrieval.
    if (/(?<!\d)(?:18|19|20|21)\d{2}(?!\d)/u.test(normalized.replace(fullDate, " "))) return null;
    const dates = new Set(normalized.match(fullDate));
    return dates.size === 1 ? [...dates][0] : null;
  };
  const summaryDate = soleDate(summary);
  if (!summaryDate) return null;
  const scanned = soleDate(page);
  if (!scanned || scanned.slice(0, -4) !== summaryDate.slice(0, -4)) return null;
  if (scanned === summaryDate && (dateIsUncertain(page) || dateIsUncertain(summary))) return null;
  return { scanned, summary: summaryDate };
}

function dateWarning({ scanned, summary }: NonNullable<DocumentEvidence["dateDiscrepancy"]>) {
  return `Das Jahr ist unklar. Im erkannten Text steht ${scanned}, in der Zusammenfassung ${summary}. Bitte prüfe das Datum im Original.`;
}

/** The summary is only a warning. Cite the literal scanned date, never
 * manufacture a second quote or display one year as the winning answer. */
export function compareScannedDate(pages: DocumentEvidence[], question: string): VerifiedDocumentAnswer | null {
  if (pages.length !== 1) return null;
  const page = pages[0];
  const dates = page.dateDiscrepancy;
  const scanned = dates?.scanned ?? page.matchingSummaryDate;
  if (!scanned || dateIsUncertain(page.text)) return null;
  const quote = page.text.match(/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}\.\s*(?:\d{1,2}\.|\p{L}{3,9}\.?\s)\s*\d{4})\b/gu)
    ?.find(value => normalizeFactText(value) === scanned);
  if (!quote) return null;
  let text = dates ? dateWarning(dates) : `Ja, im erkannten Text und in der Zusammenfassung steht jeweils der ${scanned}.`;
  if (/\bstempel\b/iu.test(question)) {
    const label = page.text.slice(0, page.text.indexOf(quote));
    if (!/(?:^|\n)\s*stempel(?:datum)?\s*:?\s*$/iu.test(label)) {
      // A return slip may contain only a return date. Report the two
      // readings as such, never infer which marks were stamped.
      if (!dates || !/(?:^|\n)\s*rückgabe\s*:?\s*$/iu.test(label)) return null;
      text = `Ob das Datum vom Stempel stammt, ist unklar. Zur Rückgabe steht im erkannten Text ${scanned}, in der Zusammenfassung ${dates.summary}. Bitte prüfe das Original.`;
    }
  }
  return {
    text,
    state: dates ? "conflict" : "answered",
    preserveWording: true,
    sources: [{
      document_id: page.documentId, title: page.title, page_number: page.page ?? undefined,
      quote, excerpt: quote, cited: true, origin: "semantic", score: 1, has_original: page.hasOriginal,
    }],
  };
}

/** A relative date written in a letter refers to the author’s day. Require
 * an absolute date for turning it into an appointment relative to now. */
export function unsupportedRelativeDay(text: string, evidence: string, now: Date,
  { page = evidence, question = "", people = [] }: { page?: string; question?: string; people?: string[] } = {},
): boolean {
  const normalized = normalizeEvidence(text)
    .replace(/\bam morgen\b/gu, "")
    .replace(/\b(heute|gestern|morgen|übermorgen) morgen\b/gu, "$1");
  const days = normalized.match(/(?<!\p{L})(?:heute|gestern|morgen|übermorgen|heutigen?|morgigen?)(?!\p{L})/gu);
  if (!days) return false;
  const berlin = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  // A date elsewhere in a message cannot anchor a different event.
  // Ask for a narrower quote or an absolute answer for compound passages.
  // Check original cells too: quote matching deliberately collapses whitespace.
  const quoted = comparableEvidence(evidence);
  if (!quoted || !page.split(/[\r\n|\t]|<br\s*\/?>|<\/t[dh]>/iu).some(cell =>
    comparableEvidence(cell).includes(quoted))) return true;
  const passage = normalizeFactText(evidence);
  if (/[.!?;,…]\s|\b(?:und|aber|oder|während)\b/u.test(passage)) return true;
  // A shared name or time alone cannot identify an event. Use the question
  // for terse replies such as "Heute um 18:30 Uhr." Prefer absolute dates
  // whenever the event cannot be matched without guessing.
  const eventWords = (value: string) => (value.match(/\p{L}{4,}/gu) ?? []).filter(word =>
    !days.includes(word) && !documentMembers(word, people).length &&
    !/^(?:wann|genau|denn|bitte|eigentlich|nochmal|nochmals|jetzt|welche|uhrzeit|eure|deine|heute|abend|mittag|wird|findet|statt|steht|dann|laut|diese|dazu|noch)$/u.test(word));
  const stated = eventWords(normalized);
  const event = stated.length ? stated : eventWords(normalizeEvidence(question));
  const words = new Set(passage.match(/\p{L}+/gu));
  if (!event.length || !event.every(word => words.has(word))) return true;
  const times = (value: string): string[] => value.match(/\b\d{1,2}(?::\d{2}|\s*uhr\b)/gu) ?? [];
  const sourceTimes = times(passage);
  if (sourceTimes.length > 1 || times(normalized).some(time => !sourceTimes.includes(time))) return true;
  const dates = new Set(passage.match(/\b\d{1,2}\.\d{1,2}\.\d{4}\b/gu));
  if (dates.size !== 1) return true;
  return days.some(day => {
    const shift = day === "gestern" ? -1 : day === "übermorgen" ? 2 : day.startsWith("morg") ? 1 : 0;
    const date = new Date(berlin + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() + shift);
    return !dates.has(`${date.getUTCDate()}.${date.getUTCMonth() + 1}.${date.getUTCFullYear()}`);
  });
}

const PERSONAL_QUESTION = /\b(?:mein(?:e|en|em|er|es)?|habe ich|bin ich|war ich|ich habe|ich bin)\b/iu;
const PERSONAL_CLAIM = /\b(?:dein(?:e|en|em|er|es)?|du (?:hast|bist|warst|bekommst)|auf dich|dir gehört)\b/iu;

/** Resolve an abbreviated name only if exactly one profile owns it. */
function documentMembers(text: string, people: string[]): string[] {
  const aliases = new Map<string, string>();
  for (const name of people) {
    const first = name.trim().split(/\s+/u)[0];
    if (first && first !== name && !people.some(other =>
      other !== name && normalizeEvidence(other).split(" ")[0] === normalizeEvidence(first))) {
      aliases.set(first, name);
    }
  }
  return [...new Set(findMentionedMembers(text, [...people, ...aliases.keys()])
    .map(name => aliases.get(name) ?? name))];
}

// A contact field does not say who earned a degree or owns a contract.
function attributionText(source: string, question: string) {
  if (/\b(?:kontakt\w*|ansprech\w*|erreich\w*|telefon\w*)\b/iu.test(question)) return source;
  return source.replace(/\b(?:kontakt(?:person)?|ansprechpartner(?:in)?|rückfragen)\b[\s:–-]*[^.?!;\n|]*/giu, " ");
}

export function misattributesDocument(
  text: string, question: string, evidence: string, people: string[], speaker?: string | null,
): boolean {
  if (!PERSONAL_CLAIM.test(text)) return false;
  if (!speaker && !PERSONAL_QUESTION.test(question)) return false;
  const named = documentMembers(attributionText(evidence, question), people);
  if (!named.length) return documentMembers(evidence, people).length > 0;
  return named.some(name => name !== speaker);
}

/** Present/future wording: the thing is still running or still ahead. */
const STILL_RUNNING = /\b(?:endet|enden|läuft|laufen|gilt|gelten|gültig|wird|werden|muss|müssen|fällig|beginnt|beginnen|startet|starten|findet|finden)\b/u;
/** Past wording that already places the date behind us. */
const ALREADY_PAST = /\b(?:war|waren|endete|endeten|lief|liefen|galt|galten|wurde|wurden|abgelaufen|ausgelaufen|aufgehoben|vorbei|bereits|schon|begann|fand|hatte|hatten|damals|seit)\b/u;

/**
 * A sentence that names a date already behind `today` but talks about it
 * as if it were still running or ahead — "Der Gutschein endet am
 * 31.07.2026" in October 2026. The letter said it in the future tense; the
 * family hears it today. Returns the offending date, or null.
 */
export function pastDateStatedAsFuture(text: string, today: Date): string | null {
  const todayIso = today.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  for (const sentence of normalizeFactText(text).split(/(?<=[.!?])\s+(?=\D)|\n+/u)) {
    if (!STILL_RUNNING.test(sentence) || ALREADY_PAST.test(sentence)) continue;
    for (const match of sentence.matchAll(/(?<![\d.])(\d{1,2})\.(\d{1,2})\.(\d{4})(?!\d)/gu)) {
      const [, day, month, year] = match;
      const iso = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
      if (iso < todayIso) return match[0];
    }
  }
  return null;
}

/** A numeric claim must occur in its own evidence, not just somewhere in the results. */
export function numbersAreSupported(answer: string, quote: string): boolean {
  const facts = normalizeFactText(answer).match(/\d+(?:[.,:/-]\d+)*/g) ?? [];
  const evidence = new Set(normalizeFactText(quote).match(/\d+(?:[.,:/-]\d+)*/g) ?? []);
  return facts.every((fact) => evidence.has(fact));
}

const CURRENCY_AMOUNT = /(\d+(?:[.,]\d+)?)\s*(?:€|euros?\b)/giu;
const FACT_DATE = /(?<![\d.])(\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2}))(?!\d)/gu;

function escapeForRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function amountValue(raw: string): number {
  return Number(raw.replace(",", "."));
}

/** Dates compare as the family reads them: a leading zero is decoration,
 * "01.10.26" and "1.10.26" are the same day. */
function dateValue(raw: string): string {
  return raw.replace(/(^|[./-])0+(\d)/gu, "$1$2");
}

function fieldPattern(field: string, flags: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeForRegex(field)}(?![\\p{L}])`, flags);
}

/**
 * The one value a text pairs with this occurrence of a field. A form row
 * carries several values, and a window that accepts any of them lets the
 * neighbouring field's amount stand in for this one — the exact swap this
 * guard exists to catch. The form's own reading order decides: the value
 * after the label is the label's, and only when none follows may one
 * before it claim the field. The claim itself is prose, so there the
 * nearest value in either direction is the one it names.
 */
function nearestValue(
  text: string,
  values: RegExp,
  start: number,
  end: number,
  reach: number,
  direction: "any" | "after" = "any",
): string | null {
  let nearest: string | null = null;
  let bestDistance = Infinity;
  for (const match of text.matchAll(values)) {
    const from = match.index!;
    if (direction === "after" && from < end) continue;
    const distance = from >= end ? from - end : start - (from + match[0].length);
    if (distance < 0 || distance > reach || distance >= bestDistance) continue;
    bestDistance = distance;
    nearest = match[1]!;
  }
  return nearest;
}

/** The value each quoted passage shows at the field. The "…" between
 * joined passages means "not adjacent": a value from a different passage
 * never counts as belonging to the field. */
function valuesAtField(passages: string[], field: string, values: RegExp, reach = 30): string[] {
  const found: string[] = [];
  for (const passage of passages) {
    for (const occurrence of passage.matchAll(fieldPattern(field, "giu"))) {
      const fieldStart = occurrence.index!;
      const fieldEnd = fieldStart + occurrence[0].length;
      const value = nearestValue(passage, values, fieldStart, fieldEnd, reach, "after")
        ?? nearestValue(passage, values, fieldStart, fieldEnd, reach);
      if (value) found.push(value);
    }
  }
  return found;
}

/** The page's own rows. A form pairs a label with its value on one line,
 * so the line — not a character window — is the honest boundary for
 * "these two belong together". */
function pageRows(pageText: string, prepare: (text: string) => string): string[] {
  return pageText.split(/\r?\n/).map(prepare).filter(Boolean);
}

/** Capitalized words that could name a form field. A person is never one. */
function claimFields(claimText: string, people: string[]): string[] {
  return [...new Set([...claimText.matchAll(/\p{Lu}\p{Ll}{4,}/gu)].map((match) => match[0]!))]
    .filter((field) => !people.some((person) => matchesPersonName(field, person)));
}

type Span = { text: string; start: number; end: number };

function spans(text: string, pattern: RegExp): Span[] {
  return [...text.matchAll(pattern)].map((match) => ({
    text: match[1] ?? match[0]!,
    start: match.index!,
    end: match.index! + match[0].length,
  }));
}

/** Characters between two spans, 0 where they touch. */
function between(left: Span, right: Span): number {
  if (right.start >= left.end) return right.start - left.end;
  if (left.start >= right.end) return left.start - right.end;
  return 0;
}

function closest<T extends Span>(candidates: T[], target: Span, reach: number): T | null {
  let nearest: T | null = null;
  let shortest = Infinity;
  for (const candidate of candidates) {
    const distance = between(candidate, target);
    if (distance > reach || distance >= shortest) continue;
    shortest = distance;
    nearest = candidate;
  }
  return nearest;
}

/**
 * What the claim itself pairs with each field. Proximity alone reads a
 * sentence backwards: "Der Vertrag endet am 31.12.2027. Die Kündigung
 * ging am 05.08.2027 ein" puts the first date six characters from
 * "Kündigung" and its own date eight. So a label and a value belong
 * together only within one sentence, and only when each is the other's
 * nearest — a value the neighbouring label owns is not this label's.
 */
function claimedValues(claim: string, fields: string[], values: RegExp, reach: number): Map<string, string> {
  const pairs = new Map<string, string>();
  for (const sentence of claim.split(/(?<=[.!?])\s+|\n+/u)) {
    const labels = fields.flatMap((field) =>
      spans(sentence, fieldPattern(field, "giu")).map((span) => ({ ...span, field })));
    const found = spans(sentence, values);
    for (const label of labels) {
      const value = closest(found, label, reach);
      if (!value || closest(labels, value, reach) !== label) continue;
      if (!pairs.has(label.field)) pairs.set(label.field, value.text);
    }
  }
  return pairs;
}

/**
 * A claim pairs a named field with a value; the evidence has to show that
 * same pair. Only fields the evidence itself names take part — a word the
 * page never uses must not win the pairing away from the field it does.
 * The page's own rows then decide, and the quote testifies only where the
 * rows cannot: when the row keeps its value on the next line, or when no
 * page text was given at all. A joined quote must not create a pairing
 * the page never made.
 */
function fieldValueMismatch(
  claim: string,
  passages: string[],
  rows: string[],
  fields: string[],
  values: RegExp,
  same: (left: string, right: string) => boolean,
): { field: string; claimed: string; shown: string } | null {
  const named = fields.filter((field) =>
    passages.some((passage) => fieldPattern(field, "iu").test(passage)));
  for (const [field, claimed] of claimedValues(claim, named, values, 60)) {
    const bound = rows.length
      ? rows.flatMap((row) => valuesAtField([row], field, values, row.length))
      : [];
    const shown = bound.length ? bound : valuesAtField(passages, field, values);
    if (!shown.length) continue;
    if (shown.every((value) => !same(value, claimed))) {
      return { field, claimed, shown: shown[0]! };
    }
  }
  return null;
}

/**
 * A claim that assigns an amount to a named field ("44,10 € für die
 * Folgeabbuchungen") must not quote a page that pairs that same field with
 * a different amount. On a form the amount fields sit close together, and
 * a swapped pair passes every other check while saying the opposite of
 * what the page says.
 */
export function amountFieldMismatch(
  claimText: string,
  quote: string,
  people: string[] = [],
  pageText = "",
): { field: string; claimed: string; shown: string } | null {
  const fields = claimFields(claimText, people);
  if (!fields.length) return null;
  return fieldValueMismatch(
    // "am 31. Dezember" would otherwise look like the end of a sentence
    // and cut a label away from the amount that belongs to it.
    normalizeFactText(claimText),
    quotePassages(quote).map(comparableEvidence),
    pageText ? pageRows(pageText, comparableEvidence) : [],
    fields,
    CURRENCY_AMOUNT,
    (left, right) => amountValue(left) === amountValue(right),
  );
}

/**
 * The same rule for dates, and only for a quote assembled from several
 * passages. A page that labels two dates ("Kündigungsfrist 31.07.2027",
 * "Gültigkeitsende 31.08.2027") reads unambiguously in its own order; a
 * joined quote can put either label next to either date, and nothing else
 * in the chain would notice, because both dates do stand on that page.
 * A contiguous passage needs no such proof — it is the page's own order.
 */
export function dateFieldMismatch(
  claimText: string,
  quote: string,
  people: string[] = [],
  pageText = "",
): { field: string; claimed: string; shown: string } | null {
  const passages = quotePassages(quote);
  if (passages.length < 2) return null;
  const fields = claimFields(claimText, people);
  if (!fields.length) return null;
  return fieldValueMismatch(
    normalizeFactText(claimText),
    passages.map(normalizeFactText),
    pageText ? pageRows(pageText, normalizeFactText) : [],
    fields,
    FACT_DATE,
    (left, right) => dateValue(left) === dateValue(right),
  );
}

export const documentAnswerSchema = z.object({
  claims: z.array(z.object({
    text: z.string().trim().min(1).max(700),
    document_id: z.string().uuid(),
    page_number: z.number().int().positive().nullable(),
    quote: z.string().trim().min(8).max(1_600),
    highlight: z.string().trim().min(1).max(100).optional(),
  })).min(0).max(5),
  state: z.enum(["answered", "partial", "conflict", "not_found"]),
  gap: z.string().trim().max(350).optional(),
});
export type DocumentAnswerClaim = z.infer<typeof documentAnswerSchema>["claims"][number];

/**
 * How many passages one quote may be assembled from. A form chains the
 * name to the base amount, the discount and the result — five or six
 * fields; more than this stops being a quotation and starts being a
 * sentence built out of scattered words.
 */
const MAX_QUOTE_PASSAGES = 6;

/** An explicit gap in a quotation: "…", "...", "[…]", or a blank line. */
const QUOTE_GAP = /\s*(?:\[\s*(?:…|\.\.\.)\s*\]|…|\.\.\.)\s*|\n\s*\n/u;

/**
 * A form spreads one fact across fields that are far apart: the name at the
 * top of the page, the amount thirty lines below. Such a fact cannot be
 * proven by a single contiguous passage, so a quote may skip — but every
 * passage it does contain must still stand verbatim on that one page, in
 * the order quoted.
 */
export function quotePassages(quote: string): string[] {
  return quote
    .split(QUOTE_GAP)
    .map((passage) => passage.trim())
    .filter(
      (passage) =>
        comparableEvidence(passage).replace(/[^\p{L}\p{N}]/gu, "").length > 0,
    );
}

/** Every passage present on the page, in the order the quote gives them. */
export function pageCarriesQuote(pageText: string, passages: string[]): boolean {
  if (!passages.length) return false;
  return [normalizeEvidence, comparableEvidence].some((normalize) => {
    const page = normalize(pageText);
    let cursor = 0;
    return passages.every((passage) => {
      const needle = normalize(passage);
      if (!needle) return false;
      const found = page.indexOf(needle, cursor);
      if (found < 0) return false;
      cursor = found + needle.length;
      return true;
    });
  });
}

export interface VerifiedDocumentAnswer {
  text: string;
  sources: ChatSource[];
  state: "answered" | "partial" | "conflict" | "not_found";
  gap?: string;
  /** A source discrepancy or clarification must survive final wording. */
  preserveWording?: boolean;
  unverified_claims?: string[];
}

export function verifyDocumentAnswer(
  args: unknown,
  evidence: DocumentEvidence[],
  people: string[] = [],
  question = "",
  { today, subject = question, speaker }: { today?: Date; subject?: string; speaker?: string | null } = {},
): VerifiedDocumentAnswer | { error: string } {
  const parsed = documentAnswerSchema.safeParse(args);
  if (!parsed.success) return { error: "Nutze claims mit Text, document_id, page_number und wörtlichem Zitat, sowie state." };
  if (!parsed.data.claims.length && (parsed.data.state === "answered" || !parsed.data.gap)) return { error: "Eine beantwortete Frage braucht einen Beleg; ohne Beleg beschreibe die konkrete Lücke in gap." };
  const requested = documentMembers(subject, people);
  const ownQuestion = !requested.length && PERSONAL_QUESTION.test(subject)
    && !/\bmein(?:e|en|em|er|es)?\s+(?:kind|sohn|tochter|frau|mann|partner|familie|eltern)\p{L}*/iu.test(subject);
  const wantsClock = /\b(?:um (?:wie\s*viel|welche) uhr|uhrzeit)\b/iu.test(question);
  if (parsed.data.state === "answered" && wantsClock
    && !parsed.data.claims.some(claim => /\b\d{1,2}(?::\d{2}\b|(?:\.\d{2})?\s*Uhr\b)/iu.test(claim.text))) {
    return { error: "Nenne die belegte Uhrzeit. Fehlt sie, benenne die Lücke statt nur das Datum zu nennen." };
  }
  const temporalQuestion = /\bwann\b|um welche uhrzeit/iu.test(question);
  const clock = /\b\d{1,2}:\d{2}\b/u;
  if (parsed.data.state === "answered" && temporalQuestion
    && parsed.data.claims.some(claim => clock.test(claim.quote))
    && !parsed.data.claims.some(claim => clock.test(claim.text) || /\b\d{1,2}\s*Uhr\b/u.test(claim.text) || /\b\d{1,2}\.\d{1,2}\.\d{4}\b/u.test(normalizeFactText(claim.text)))) {
    return { error: "Die Frage fragt nach der Zeit. Nenne die passende Uhrzeit aus dem Beleg; ein Ort allein beantwortet sie nicht." };
  }
  // The quote is the proof, the page number only its address: a quote
  // found word for word on another read page of the same document is
  // that page's claim (models miscount pages of multi-page scans). The
  // stated page still wins when it carries the quote.
  const citedPage = (claim: DocumentAnswerClaim, passages: string[]): DocumentEvidence | undefined =>
    evidence.find((item) => item.documentId === claim.document_id && item.page === claim.page_number
      && pageCarriesQuote(item.text, passages))
    ?? evidence.find((item) => item.documentId === claim.document_id && pageCarriesQuote(item.text, passages));
  // One unverifiable claim must not discard the verified ones: a multi-part
  // question (several documents, a second child's unreadable slip) keeps its
  // verified parts and reports only the failing claims for correction.
  const pageContent = (page: DocumentEvidence) => `${page.title ?? ""}\n${page.text}`;
  const claimMembers = (page: DocumentEvidence, claim: DocumentAnswerClaim) => {
    const onPage = documentMembers(attributionText(pageContent(page), subject), people);
    // A name elsewhere on a shared page does not identify this entry.
    if (onPage.length <= 1) return onPage;
    const inQuote = documentMembers(attributionText(claim.quote, subject), people);
    if (inQuote.length) return inQuote.filter(name => onPage.includes(name));
    // A fee on a registration form can belong to its sole named applicant
    // even if another member is listed for the family discount.
    if (/€|\beuro\b/iu.test(claim.quote) && !ownQuestion && requested.length <= 1) {
      const fields = page.text.match(/\bvorname\b[^\n|]*/giu) ?? [];
      if (fields.length === 1) {
        const applicants = documentMembers(fields[0], onPage);
        const start = page.text.indexOf(fields[0]);
        const section = page.text.slice(start).split("\n");
        const boundary = section.findIndex(line =>
          documentMembers(line, onPage).some(name => !applicants.includes(name)));
        const block = section.slice(0, boundary < 0 ? undefined : boundary).join("\n");
        if (applicants.length === 1 && pageCarriesQuote(block, quotePassages(claim.quote))) return applicants;
      }
    }
    return [];
  };
  const claimProblem = (claim: DocumentAnswerClaim): string | null => {
    // Markup-only quotes ("<br><br>") normalize to "" and would match any page.
    if (comparableEvidence(claim.quote).replace(/[^\p{L}\p{N}]/gu, "").length < 8) {
      return "Zitiere eine zusammenhängende Originalstelle mit echtem Text aus der Unterlage.";
    }
    const passages = quotePassages(claim.quote);
    if (passages.length > MAX_QUOTE_PASSAGES) {
      return `Ein Beleg darf aus höchstens ${MAX_QUOTE_PASSAGES} Stellen derselben Seite bestehen. Zitiere weniger, dafür zusammenhängende Ausschnitte.`;
    }
    const page = citedPage(claim, passages);
    if (!page) return "Die zitierte Stelle wurde so noch nicht gelesen. Lies die passende Seite mit read_document und übernimm das Zitat wörtlich. Bei einem Formular darfst du Feldbeschriftung und Wert mit '...' verbinden, solange beide wörtlich auf derselben Seite stehen.";
    // A source without a page number is one aggregate text: joining
    // passages across it could pair a person or an amount from one letter
    // with the words of another. Only a real page may be quoted in parts.
    if (page.page === null && passages.length > 1) {
      return "Für diese Fundstelle liegen keine Seitenzahlen vor. Zitiere eine einzelne zusammenhängende Stelle statt mehrerer Stellen.";
    }
    // A real quote for a sibling can still answer the wrong question.
    const sourceText = pageContent(page);
    const sourcePeople = claimMembers(page, claim);
    const namedInClaim = documentMembers(claim.text, people);
    if ((requested.length === 1 || ownQuestion) && sourcePeople.length !== 1
      && documentMembers(sourceText, people).length) {
      return "Die Zuordnung ist unklar. Zitiere die Stelle mit der gesuchten Person und ihrer Angabe zusammen.";
    }
    if ((PERSONAL_CLAIM.test(claim.text) && (speaker || ownQuestion) && sourcePeople.some(name => name !== speaker))
      || (ownQuestion && speaker && sourcePeople.some(name => name !== speaker)
        && !namedInClaim.some(person => person !== speaker && sourcePeople.includes(person)))) {
      return "Die Unterlage nennt ein anderes Familienmitglied. Suche nach der fragenden Person. Fehlt ihr Beleg, nenne den abweichenden Namen aus dem Beleg und frage, ob diese Person gemeint ist. Schreibe nicht „dein“.";
    }
    if (today && unsupportedRelativeDay(claim.text, claim.quote, today, { page: page.text, question: subject, people })) {
      return "Das Datum relativ zu heute ist nicht belegt. Nenne nur die belegte Angabe, etwa die vereinbarte Uhrzeit, ohne einen aktuellen Termin zu behaupten.";
    }
    if (requested.length === 1 && sourcePeople.length && !sourcePeople.includes(requested[0])) {
      return "Die Fundstelle nennt ein anderes Familienmitglied. Suche nach der gefragten Person oder benenne die Lücke.";
    }
    if (namedInClaim.some(name => !sourcePeople.includes(name))) {
      return "Die genannte Person gehört nicht zu dieser Fundstelle. Lies die Unterlage der richtigen Person.";
    }
    if (validityDateConflict(claim.text, claim.quote)) return "Die Ticketgültigkeit wurde mit einem anderen Datum verwechselt. Zitiere das Gültigkeitsende, nicht die Kündigungsfrist.";
    const staleDate = today ? pastDateStatedAsFuture(claim.text, today) : null;
    if (staleDate) return `Der ${staleDate} liegt schon in der Vergangenheit. Formuliere die Aussage so, wie sie heute stimmt, z. B. „ist am ${staleDate} abgelaufen“ oder „war am ${staleDate}“.`;
    if (!numbersAreSupported(claim.text, claim.quote)) return "Ein Datum oder eine Zahl der Aussage steht nicht in ihrem Beleg. Prüfe die Gültigkeit bzw. Frist auf der Originalseite und korrigiere die Aussage.";
    const mismatch = amountFieldMismatch(claim.text, claim.quote, people, page.text);
    if (mismatch) return `Die Aussage nennt bei „${mismatch.field}“ den Betrag ${mismatch.claimed} €, der Beleg zeigt dort ${mismatch.shown} €. Übernimm Feldname und Betrag so, wie sie auf der Seite zusammenstehen.`;
    const wrongDate = dateFieldMismatch(claim.text, claim.quote, people, page.text);
    if (wrongDate) return `Die Aussage nennt bei „${wrongDate.field}“ das Datum ${wrongDate.claimed}, der Beleg zeigt dort ${wrongDate.shown}. Übernimm Beschriftung und Datum so, wie sie auf der Seite zusammenstehen.`;
    const normalizedHighlight = claim.highlight
      ? normalizeFactText(readableQuote(claim.highlight))
      : null;
    if (normalizedHighlight && (
      !normalizeFactText(readableQuote(claim.quote)).includes(normalizedHighlight)
      || !normalizeFactText(readableQuote(claim.text)).includes(normalizedHighlight)
    )) {
      return "Die Hervorhebung muss sowohl in der Antwort als auch im Beleg stehen.";
    }
    return null;
  };
  const sources: ChatSource[] = [];
  const verifiedTexts: string[] = [];
  let conflictingDate = false;
  let differentOwner = false;
  const problems: string[] = [];
  for (const claim of parsed.data.claims) {
    const problem = claimProblem(claim);
    if (problem) { problems.push(problem); continue; }
    const passages = quotePassages(claim.quote);
    const page = citedPage(claim, passages)!;
    if (ownQuestion && speaker) {
      const named = claimMembers(page, claim);
      differentOwner ||= named.some(name => name !== speaker);
    }
    const dates = page.dateDiscrepancy;
    if (dates && normalizeFactText(claim.quote).includes(dates.scanned)
      && (temporalQuestion || /\b(?:datum|tag|jahr|frist)\b/iu.test(question) || normalizeFactText(claim.text).includes(dates.scanned))) {
      conflictingDate = true;
      verifiedTexts.push(dateWarning(dates));
    } else {
      verifiedTexts.push(claim.text);
    }
    // A form quote skips between fields; keep the skip visible to the family
    // instead of showing distant fields as one continuous passage.
    const shownQuote = readableQuote(passages.length > 1 ? passages.join(" … ") : claim.quote);
    sources.push({ document_id: page.documentId, title: page.title, excerpt: shownQuote,
      score: 1, origin: "semantic", page_number: page.page ?? undefined,
      quote: shownQuote, highlight: conflictingDate ? undefined : claim.highlight && readableQuote(claim.highlight), cited: true, has_original: page.hasOriginal });
  }
  // A real quote for an issue date cannot prove agreement about a stamp.
  // Apply the same comparison even after a normal search or a model retry.
  if (citedFollowUp(question) === "compare" && /\bstempel\b/iu.test(question) && evidence.length) {
    const citedIds = new Set(sources.map(source => source.document_id));
    const comparison = compareScannedDate(evidence.filter(page => citedIds.has(page.documentId)), question);
    if (comparison && sources.length && !problems.length) return comparison;
    const gap = "Ich kann das Stempeldatum und die Angabe in der Zusammenfassung nicht sicher vergleichen. Bitte prüfe den Stempel im Original.";
    return { text: gap, gap, sources: [], state: "partial", preserveWording: true };
  }
  // An empty-claims answer with a named gap is the honest not-found path;
  // only claims that failed verification justify an error return.
  if (parsed.data.claims.length && !verifiedTexts.length) return { error: problems[0] ?? "Jede Aussage braucht einen Beleg aus einer gelesenen Seite." };
  if (!conflictingDate && parsed.data.state === "conflict" && parsed.data.claims.length < 2) {
    return { error: "Ein Widerspruch braucht beide belegten Angaben." };
  }
  const gap = differentOwner && !conflictingDate
    ? "Für dich kann ich das damit nicht bestätigen. Meinst du diese Unterlage?"
    : parsed.data.gap;
  if (gap && today && unsupportedRelativeDay(gap, "", today)) {
    return { error: "Benenne bei einer Lücke nur die fehlende Angabe. Leite aus einer alten Nachricht keinen aktuellen Termin ab." };
  }
  // Naming where the model looked ("Seite 1 und 2") is navigation, not a
  // fact; every other digit in a gap could smuggle an unproven number past
  // the claims check. The grammar stays narrow on purpose: a comma or a
  // spaced dash does not continue a page reference, so "Auf Seite 1, 500
  // Euro" keeps the number the guard has to see.
  const gapWithoutPageReferences = gap?.replace(
    /\b(?:seiten?|s\.)\s*\d{1,4}(?!\d)(?:(?:\s*(?:und|bis)\s*\d{1,3}|\s*[-–]\s*\d{1,2}|[-–]\d{1,3})(?!\d))*/giu, " ",
  );
  if (gapWithoutPageReferences && /\d/.test(gapWithoutPageReferences)) return { error: "In gap nur die fehlende Information benennen. Konkrete Zahlen gehören in belegte claims." };
  // Two registrations often warrant one identical sentence per page. The
  // family reads that sentence once; both page citations stay attached.
  const claimTexts = [...new Set(verifiedTexts)];
  const text = claimTexts.join("\n\n") + (gap ? `${claimTexts.length ? "\n\n" : ""}${gap}` : "");
  if (conflictingDate) return { text, sources, state: "conflict", preserveWording: true, gap: gap || undefined,
    ...(problems.length ? { unverified_claims: problems } : {}) };
  if (differentOwner) return { text, sources, state: "partial", gap, preserveWording: true,
    ...(problems.length ? { unverified_claims: problems } : {}) };
  if (!problems.length) return { text, sources, state: parsed.data.state, gap: gap || undefined };
  // Unverified claims remain open parts of the question: the honest state is
  // partial (or conflict, when the contradiction itself is verified twice).
  const state = parsed.data.state === "conflict" && verifiedTexts.length >= 2 ? "conflict" : "partial";
  return { text, sources, state, gap: gap || undefined, unverified_claims: problems };
}

/** Distinguish the common, high-risk validity/cancellation pair within one quote. */
export function validityDateConflict(answer: string, quote: string): boolean {
  const text = normalizeFactText(answer);
  const evidence = normalizeFactText(quote);
  if (!/(gültig|gilt\b|gültigkeit)/.test(text)) return false;
  const dates = text.match(/\b\d{1,2}\.\d{1,2}\.\d{4}\b/g) ?? [];
  if (!dates.length) return false;
  const labelled = [...evidence.matchAll(/(?:gültig(?:keitsende|keit)?|gilt)[^.!?\n]{0,50}?(\d{1,2}\.\d{1,2}\.\d{4})(?:\s*(?:bis|–|-)\s*(\d{1,2}\.\d{1,2}\.\d{4}))?/g)].flatMap((match) => match[2] && dates.length === 1 && /bis|endet|ablauf|läuft.*ab/.test(text) ? [match[2]] : [match[1], match[2]].filter(Boolean));
  if (labelled.length) return dates.some((date) => !labelled.includes(date));
  return /kündig/.test(evidence) && !/gültig|gilt\b/.test(evidence);
}
