import { z } from "zod";

// Resolve written months across languages, independently of the language
// of the request. Never infer a missing year or guess the order of 03/04.
const months = new Map<string, number>();
for (const locale of ["de", "en", "fr", "es", "it", "pt", "nl", "tr"]) {
  const format = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
  for (let month = 1; month <= 12; month++)
    months.set(format.format(Date.UTC(2024, month - 1, 1)).toLowerCase(), month);
}
const monthName = [...months.keys()].join("|");
const written = new RegExp(String.raw`\b(\d{1,2})\.?\s+(?:de )?(${monthName})(?!\p{L})(?:\s+(?:de )?(\d{4}))?`, "giu");
const monthFirst = new RegExp(String.raw`(?<!\p{L})(${monthName})\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b`, "giu");
const numeric = (day: string, month: string, year?: string) =>
  day + "." + months.get(month.toLowerCase()) + "." + (year ?? "");

export function numericDates(text: string) {
  return text.normalize("NFKC").replace(/\p{Cf}/gu, "")
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/gu, "$3.$2.$1")
    .replace(written, (_, day, month, year) => numeric(day, month, year))
    .replace(monthFirst, (_, month, day, year) => numeric(day, month, year));
}

const datePattern = /\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/gu;
const due = /(?:^|\s)(?:bis(?: zum)?|spätestens am|(?:zahlungs)?frist|fällig(?: am)?|zahlbar bis|(?:due|payable)(?: date| by| on)?|deadline|by|no later than|hasta el|antes del|a más tardar el|vencimiento|au plus tard le|avant le|échéance|entro il|scadenza|até(?: o dia)?|vencimento|uiterlijk)\s*:?\s*$/iu;

function iso(m: RegExpMatchArray) {
  return z.iso.date().safeParse([m[3], m[2].padStart(2, "0"), m[1].padStart(2, "0")].join("-")).data;
}

export function deadline(text: string) {
  const input = numericDates(text);
  for (const match of input.matchAll(datePattern))
    if (due.test(input.slice(0, match.index))) return iso(match);
}

const timeToken = /(?<![\d:])(\d{1,2})(?:(?::|h)(\d{2})(?![\d:])\s*(?:(?:uhr|hrs?|h|[ap]\.?m\.?)(?!\p{L}))?|\s*(?:uhr|h|[ap]\.?m\.?)(?!\p{L})|(?=\s*(?:bis|to|until|[-–—])\s*\d{1,2}(?::\d{2})?\s*(?:uhr|h|[ap]\.?m\.?)(?!\p{L})))/giu;
// A single AM/PM marker qualifies the whole range. Keep explicit markers
// on each endpoint and reject reversed ranges instead of inferring a rollover.
function clock(match: RegExpMatchArray, other?: RegExpMatchArray) {
  let hour = Number(match[1]);
  const marker = /([ap])\.?m/iu;
  const period = marker.exec(match[0]) ?? (other && marker.exec(other[0]));
  if (period) {
    if (hour < 1 || hour > 12) return;
    hour = hour % 12 + (period[1].toLowerCase() === "p" ? 12 : 0);
  }
  return z.iso.time({ precision: -1 }).safeParse(String(hour).padStart(2, "0") + ":" + (match[2] ?? "00")).data;
}

// Every full date printed in a quote. A two-digit year means this century.
// A date without a year stays out, so it can never confirm a claimed day.
export function quotedDays(quote: string) {
  const days = [...numericDates(quote).matchAll(/(?<![\d.])(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4}|\d{2})(?![\d:])/gu)]
    .map(match => { match[3] = match[3].padStart(4, "20"); return iso(match); });
  return [...new Set(days)];
}

const bareEnd = /(?:^|\s)(?:bis|to|until|a|à|al|às|alle|[-–—])\s*(?:um\s*)?\d/iu;
const wordEnd = /(?:^|\s)(?:bis|until|till)\s+(?!(?:um |ca\.? |etwa |circa )*\|)\S/iu;
function clockText(text: string) {
  return numericDates(text).replace(/(?<![\d.])\d{1,2}\.\s?\d{1,2}\.\s?(?:\d{4}|\d{2})(?![\d:])/gu, " ")
    .replace(/(?<![\d.])(\d{1,2})\.(\d{2})(?![\d.])/gu, "$1:$2");
}

// Two printed times are only one event when the words between them say so.
const rangeSeparator = /^\s*(?:(?:bis(?: um)?|to|until|till|[-–—]|a(?: las)?|al|à|às|alle|tot)|[,;]?\s*(?:ende|ends?|fin|fine|fim|einde)\s*:?)\s*$/iu;

// One start or one range, exactly as printed. Undefined for unrelated times,
// a third time, an impossible time or an end without a readable unit.
export function quotedClocks(quote: string) {
  const text = clockText(quote);
  const tokens = [...text.matchAll(timeToken)];
  const [first, second] = tokens;
  const rest = text.replace(timeToken, " | ");
  if (!first || tokens.length > 2 || bareEnd.test(rest) || wordEnd.test(rest)) return;
  const start = clock(first, second);
  if (!second) return start && [start];
  const end = clock(second, first);
  if (!start || !end || end <= start || !rangeSeparator.test(text.slice(first.index + first[0].length, second.index))) return;
  return [start, end];
}

// A quote that stops before "pm", or before the "am" of 12 am, reads as another
// hour. Any other "am" changes nothing and is also a German word.
export function cutsPeriod(quote: string, after: string) {
  const tail = /\d{1,2}(?:[:.h]\d{2})?\s*(?:[ap]\.?)?\s*$/iu.exec(quote);
  return !!tail && /^(?:12(?:[:.h]\d{2})?\s*a|(?!12)\d{1,2}(?:[:.h]\d{2})?\s*p)\.?\s?m(?!\p{L})/iu.test(tail[0] + after);
}

const clockWord = /(?:^|[^\p{L}])(?:uhr|o[’']clock|noon|midnight|midday|mittags?|mitternacht|midi|minuit|mediodía|medianoche|mezzogiorno|mezzanotte|meio-dia|meia-noite|halb|half past|quarter (?:to|past))(?!\p{L})/iu;
const introducedClock = /(?:^|\s)(?:um|gegen|at|around|vers|a las|alle|às)\s+(?:\d{1,2}|eins?|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|huit|ocho|otto|oito)(?![\p{L}\d])/iu;
const timeLabel = /(?<!\p{L})(?:uhrzeit|zeit|beginn|start|time|heure|horaire|début|hora|horario|inicio|orario|ora|inizio|horário|início|tijd|aanvang)(?!\p{L})[\s:|*–-]*(?:(?:um|ab|von|at|from|de|dalle|das|van)\s+)?(?=\d)(.{1,30})/giu;
// "Uhrzeit: 14:30" belongs to the event wherever it stands in the letter.
export function labelledClock(text: string) {
  return [...clockText(text).matchAll(timeLabel)].some(match => mentionsClock(match[1]));
}
export function mentionsClock(text: string) {
  const rest = clockText(text);
  return clockWord.test(rest) || introducedClock.test(rest) || [...rest.matchAll(timeToken)].length > 0;
}
