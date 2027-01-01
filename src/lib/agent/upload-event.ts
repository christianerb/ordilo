import { z } from "zod";
import { deadline, quotedClocks, quotedDays } from "./document-dates";
import { quotable } from "./document-plan";
import { checkReading, type DocumentLine } from "./document-reading";
import { documentState } from "./document-state";
import { languageTag } from "./locale";

// Layout and language are independent of the question. A marginal note can
// interrupt an address, and headings and instructions can wrap across lines.
const span = z.string().min(1).max(200).nullable();
const line = z.number().int().nonnegative();
export const eventEvidence = z.strictObject({
  language: languageTag, heading: line, date: line, time: line, venue: span, address: span,
  additional: z.strictObject({
    label: z.string().min(1).max(64), clock: z.string().min(1).max(20), marksEnd: z.boolean(),
  }).nullable(),
  note: span,
});

// Unicode decimal digits occur in contiguous sets of ten. A language tag
// alone cannot predict which set a writer used, especially on mixed forms.
function asciiDigit(char: string) {
  const code = char.codePointAt(0)!;
  let first = code;
  while (/\p{Decimal_Number}/u.test(String.fromCodePoint(first - 1))) first--;
  return String((code - first) % 10);
}

// Normalize written calendar dates using the source locale's grammatical
// month forms and ordering. Never reinterpret an ambiguous numeric date.
// Only the verification copy changes. Printed spans stay in their language.
function calendarText(tag: string) {
  const language = new Intl.Locale(tag).baseName;
  const formatter = new Intl.DateTimeFormat(language, {
    day: "numeric", month: "long", year: "numeric", calendar: "gregory", timeZone: "UTC", numberingSystem: "latn",
  });
  const months = new Map<string, number>();
  for (let month = 1; month <= 12; month++) {
    const name = formatter.formatToParts(Date.UTC(2024, month - 1, 21)).find(p => p.type === "month")?.value;
    if (name) months.set(name.toLocaleLowerCase(language), month);
  }
  const escape = (literal: string) => literal.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&").replace(/\s+/gu, "\\s+");
  const parts = formatter.formatToParts(Date.UTC(2024, 0, 21)).map(({ type, value }) => {
    if (type === "month") return "(?<month>" + [...months.keys()].map(escape).join("|") + ")";
    if (type === "year") return "(?<year>\\d{4})";
    if (type === "day") return "(?<day>\\d{1,2})";
    return escape(value);
  });
  const written = new RegExp("(?<![\\p{L}\\d])" + parts.join("") + "(?![\\p{L}\\d])", "giu");
  return (value: string) => value.replace(/\p{Decimal_Number}/gu, asciiDigit).replace(written, (...args) => {
    const fields = args.at(-1) as Record<string, string>;
    const month = months.get(fields.month.toLocaleLowerCase(language));
    return month ? [fields.day, month, fields.year].join(".") : String(args[0]);
  });
}

export function checkedUploadEvent(evidence: z.infer<typeof eventEvidence>, choices: string[], lines: DocumentLine[]) {
  const title = choices[evidence.heading];
  if (!title || !choices[evidence.date] || !choices[evidence.time] || title.length > 160 || !quotable(title)) return;
  let normalize: (value: string) => string;
  try { normalize = calendarText(evidence.language); } catch { return; }
  const date = normalize(choices[evidence.date]);
  const time = normalize(choices[evidence.time]);
  const normalized = lines.map(line => ({ ...line, text: normalize(line.text) }));
  const [day] = quotedDays(date);
  const clocks = quotedClocks(time);
  if (!day || !clocks || normalized.some(line => line.state || documentState(line.text) || deadline(line.text) ||
      quotedDays(line.text).some(value => value !== day))) return;
  const [start, end] = clocks;
  const checked = checkReading({ status: "valid", statusQuote: null, dates: [{
    day, dayQuote: date, clock: "clear", start, end: end ?? null, timeQuote: time,
  }] }, normalized, true);
  if (checked.kind !== "date" || checked.caution) return;
  const source = choices.join(" ");
  function verified(value: string | null) {
    if (!value || !quotable(value)) return;
    const at = source.indexOf(value);
    if (at < 0 || (/^\p{Nd}/u.test(value) && /\p{Nd}$/u.test(source.slice(0, at))) ||
        (/\p{Nd}$/u.test(value) && /^\p{Nd}/u.test(source.slice(at + value.length)))) return;
    return value;
  }
  const venue = verified(evidence.venue);
  const address = verified(evidence.address)?.replace(/^\((.+)\)$/u, "$1");
  const location = [venue, address].filter(Boolean).join(", ");
  if (location.length > 200) return;
  let additional;
  if (evidence.additional) {
    const { label, clock, marksEnd } = evidence.additional;
    const from = choices.findIndex(text => text.includes(label));
    const at = choices.findIndex(text => text.includes(clock));
    const token = normalize(clock);
    const pair = /^(\d{1,2})\s+(\d{2})$/u.exec(token);
    const value = pair ? pair[1].padStart(2, "0") + ":" + pair[2] : quotedClocks(token)?.[0];
    if (from >= 0 && at >= from && at - from <= 3 && verified(label) && verified(clock) &&
        value && (!marksEnd || value > start) && z.iso.time({ precision: -1 }).safeParse(value).success)
      additional = { label, time: value, marksEnd };
  }
  return { title, day, start, end, location: location || undefined, additional, note: verified(evidence.note) };
}
export type UploadEvent = NonNullable<ReturnType<typeof checkedUploadEvent>>;
