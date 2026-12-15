// Words that only ever point at a family paper. Kept specific on purpose:
// a prefetch commits the turn to a verified document answer, so generic
// words that also open contact, card or task questions ("Nummer",
// "Passwort", "Frist") stay out.
const topic = /krankenkasse|krankenversicherung|versichert|police|gutschein|bescheid|bewilligung|kita\b|kindergarten|steuer|finanzamt|lohnabrechnung|gehaltsabrechnung|einkommen|erklärung|antrag|formular|kontoauszug|\biban\b|versicherungsnummer|kundennummer|vertragsnummer|mitgliedsnummer|aktenzeichen|ausweis|reisepass|führerschein|zulassung|mietvertrag|nebenkosten|garantie|quittung|kassenbon|arztbrief|impfpass|mahnung|\bbrief\b|schreiben\b|steht (?:in|auf|im)\b|ticket|bahnding|fahrkarte|klassenfahrt|elternabend|schulfest|rechnung|strom|vertrag|verträge|versicherung|einladung|kündig|\babo\b|mitglied(?:schaft)?|academy|befund|zeugnis|zeignis|zertifikat|abschluss|\bmaster\b|\bbachelor\b|nachweis|beitrag|unterlag|dokument|schulbrief|schulbücher|schulbuch|bücherrückgabe|reparatur|selbstbehalt|selbstbeteiligung|schule|fest|buffet|mitbringen|eingepackt|sporttag|bibliothek|jahreskarte|abholschein|abholen|fahrrad|termin/iu;

// Imperative forms with and without the trailing -e ("leg mir …", "lege mir …").
// The optional trailing \w* keeps inflected commands ("Verschlagworte …",
// "Tagge …", "Archiviere …") inside the pattern after stems like
// "verschlagwort" + \b, which alone only matches the bare stem.
const ACTION_VERBS = /^(?:bitte\s+)?(?:leg|erstell|lösch|speicher|schreib|markier|füg|verschlagwort|tagg|ordne|verschieb|archivier|erinner|richte)\w*\b/iu;

/**
 * A pure mutation ask ("Verschlagworte …", "Erinnere mich …") carries no
 * question the documents could answer — document hits on the way to the
 * action (e.g. resolving a document_id) are instrumental, not evidence for
 * an answer.
 */
export function isPureActionRequest(query: string): boolean {
  return ACTION_VERBS.test(query.trim());
}

/** A calendar lookup alone does not request a document answer. */
function calendarOnly(query: string): boolean {
  return /termin(?:e[ns]?|s)?\b|\b(?:kalender|agenda)\b/iu.test(query)
    && !/dokument|unterlag|einladung|brief|mail|vertrag|rechnung|zeugnis|zeignis|nachweis|befund|bescheinigung|ticket|fahrkarte|abholschein|zettel|schreiben|\bpdf\b/iu.test(query);
}

function excluded(query: string): boolean {
  return isPureActionRequest(query)
    || (calendarOnly(query) && !/^und\s+(?:wann|wo|wie|bis wann)\b/iu.test(query.trim()))
    || /^(?:was ist|was bedeutet|wie funktioniert|erklär|erkläre)\b/iu.test(query.trim());
}

/** Only complete, single-purpose continuations can skip a fresh search.
 * A new name, document, or second request must go through retrieval. */
export function citedFollowUp(query: string): "compare" | "read" | null {
  const text = query.trim().replace(/[?.!]+$/u, "").trim().replace(/^und\s+/iu, "");
  if (/^(?:stimmen (?:das jahr|das datum|die jahreszahlen|die daten) (?:auf dem stempel|im (?:scan|original|text)) und (?:das |die )?in der zusammenfassung überein|welche (?:beiden )?jahreszahlen widersprechen sich|stimmen die jahreszahlen überein)$/iu.test(text)) return "compare";
  return /^(?:(?:wie|womit) (?:sollen|sollten|können) wir (?:be)?zahlen|um wie viel uhr(?: genau)?|welches datum steht (?:wörtlich )?auf dem stempel|auf wen ist (?:das zeugnis|die urkunde) ausgestellt|wie (?:breit|hoch|lang) ist es laut der nachricht)$/iu.test(text)
    ? "read" : null;
}

/** Ellipsis or anaphora, not every question word: "Wann ist Ostern?" starts a new topic. */
function followsDocument(query: string): boolean {
  const text = query.trim();
  if (excluded(text)) return false;
  return citedFollowUp(text) !== null || /\b(?:es|sie|dort|da|dafür|dazu|davon|deren|dessen)\b/iu.test(text)
    || /\b(?:das|die|den|dies(?:e[rsnm]?)?)(?=\s*(?:[?!.]|$)|\s+(?:noch|dann|auch|jetzt|genau|insgesamt|ab|von|für)\b)/iu.test(text)
    || /^(?:und\s+)?(?:von|für|bei)\s+[\p{L}-]+\s*\?*$/iu.test(text)
    || /^(?:und\s+)?(?:wann|wo|wie lange|wie viel|wieviel|wie teuer|bis wann)\s*\?*$/iu.test(text)
    // "Und wann fährt der Zug dann ab?" — the lead-in "und" plus a question
    // word marks a continuation of the last turn, whatever it adds on top.
    || /^und\s+(?:wann|wo|wie lange|wie viel|wieviel|wie teuer|bis wann)\b/iu.test(text)
    || /^(?:und\s+)?(?:wie|womit)\s+(?:sollten|sollen|können|konnten|müssen)\s+wir\s+(?:be)?zahlen\b/iu.test(text)
    // "Haben wir die schon bezahlt?" — a bare definite pronoun object asks
    // about the thing the last turn established.
    || /^(?:und\s+)?(?:haben|habt)\s+wir\s+(?:die|das|den|sie|es)\b/iu.test(text)
    || /^(?:und\s+)?(?:wann|wo|welche zeit|um welche uhrzeit)\b.*\b(?:treffpunkt|treffen|abfahrt|bahnhof)\b/iu.test(text);
}

/** Prefetch only an explicit document question or its uninterrupted follow-up chain. */
export function documentPrefetchQuery(query: string, history: Array<{ role: string; content: string }>): string | null {
  if (excluded(query)) return null;
  if (topic.test(query) && !calendarOnly(query)) return query;
  if (!followsDocument(query)) return null;
  const continuation: string[] = [];
  for (const turn of [...history].reverse()) {
    if (turn.role !== 'user') continue;
    if (excluded(turn.content)) return null;
    if (topic.test(turn.content) && !calendarOnly(turn.content)) {
      return [turn.content, ...continuation, `Aktuelle Folgefrage: ${query}`].join("\n");
    }
    if (!followsDocument(turn.content)) return null;
    if (continuation.length < 4) continuation.unshift(turn.content.slice(0, 180));
  }
  return null;
}

/** Bare inventory requests need confirmed metadata, not OCR passages. */
export function documentInventoryRequest(query: string): { documentType: string | null } | null {
  const match = /^(?:bitte\s+)?(?:zeig(?:e)?(?:\s+mir)?|liste(?:\s+mir)?)\s+(?:alle\s+)?(?:(?:meine|unsere|die)\s+)?(dokumente|unterlagen|papiere|rechnungen|verträge|briefe|arztbriefe|versicherungen|steuerunterlagen|schulunterlagen|zugangsdaten)[.!?]?$/iu.exec(query.trim());
  if (!match) return null;
  const types: Record<string, string> = {
    rechnungen: "invoice", verträge: "contract", briefe: "letter", arztbriefe: "medical",
    versicherungen: "insurance", steuerunterlagen: "tax", schulunterlagen: "school", zugangsdaten: "credentials",
  };
  return { documentType: types[match[1].toLocaleLowerCase("de-DE")] ?? null };
}

/**
 * A question that asks which papers there are ("Welche Dokumente habe ich
 * vom Kindergarten?") rather than what one of them says. Its answer lists
 * several documents.
 */
export function documentListQuestion(query: string): boolean {
  return /\b(?:welche|alle|was für|wie viele)\b[^?]*\b(?:dokumente|unterlagen|papiere|briefe|bescheide|rechnungen|verträge|belege)\b/iu.test(query)
    || /\bwas haben wir (?:alles|zu|von|vom|über)\b/iu.test(query);
}

const LIST_NOUNS = "dokumente|unterlagen|papiere|briefe|bescheide|rechnungen|verträge|belege|schreiben";

/**
 * "Welche Dokumente habe ich vom Kindergarten?" — a request to name the
 * papers the family has on a topic. Answered from a relevance-checked
 * search, not by proving each document's content. Needs ("Welche
 * Unterlagen brauche ich für …?") and narrower content questions stay with
 * the agent.
 */
export function documentTopicListRequest(query: string): boolean {
  const text = query.trim();
  if (/\b(?:brauch|benötig|muss|müssen|soll|sollte|fehl|einreich|mitbring)\p{L}*/iu.test(text)) return false;
  // Only a named topic can use metadata alone. A predicate such as
  // "sind noch offen" requires evidence from the document itself.
  const match = new RegExp(`^(?:und\\s+)?(?:welche|was für)\\s+(?:${LIST_NOUNS})\\s+(?:habe ich|hab ich|haben wir|gibt es|liegen|sind)\\b`, "iu").exec(text)
    ?? new RegExp(`^(?:bitte\\s+)?(?:zeig(?:e)?|liste)(?:\\s+mir)?\\s+(?:alle\\s+)?(?:(?:meine|unsere|die)\\s+)?(?:${LIST_NOUNS})\\s+(?=zu|zum|zur|vom|von|über|aus)`, "iu").exec(text)
    ?? /^(?:und\s+)?was haben wir (?:alles\s+)?(?=zu|zum|zur|vom|von|über)/iu.exec(text);
  if (!match) return false;
  const tail = text.slice(match[0].length).trim();
  if (/\b(?:offen|fällig|bezahlt|unbezahlt|beglichen|gültig|abgelaufen|gekündigt|unterschrieben|überfällig|erledigt|überwiesen|ausstehend|frist|laufen|enthalten|kosten)\p{L}*/iu.test(tail)) return false;
  if (/\b(?:sind|liegen)$/iu.test(match[0]) && !/^(?:zu|zur|zum|von|vom|über|aus|für)\s/iu.test(tail)) return false;
  // The topic must be in the question itself: "Und welche Unterlagen haben
  // wir dazu?" names none, and a search for "dazu" would list whatever
  // ranks first. Such follow-ups stay with the agent, which reads the
  // conversation.
  const topicWords = text
    .slice(match[0].length)
    .toLocaleLowerCase("de-DE")
    .match(/\p{L}[\p{L}-]*/gu)
    ?.filter((word) => word.length >= 3 && !TOPIC_FILLER_WORDS.has(word)) ?? [];
  return topicWords.length > 0;
}

/** Words around a list request that name no topic. */
const TOPIC_FILLER_WORDS = new Set([
  "zum", "zur", "vom", "von", "über", "aus", "dem", "den", "der", "die", "das",
  "ihr", "ihm", "ihn", "sie", "uns", "mir", "dir", "alle", "alles", "noch",
  "dazu", "davon", "dafür", "darüber", "damit", "daraus", "dort", "hierzu",
  "dies", "diese", "diesem", "diesen", "dieser", "dieses", "denen", "deren",
  "eigentlich", "insgesamt", "bisher", "schon", "überhaupt",
]);
