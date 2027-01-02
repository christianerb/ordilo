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

const escape = (literal: string) => literal.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&").replace(/\s+/gu, "\\s+");

// CLDR places the day period before the hour in some scripts and after
// the minutes in others. Keep the distinction when verifying a 12h clock.
function dayPeriods(language: string) {
  const format = new Intl.DateTimeFormat(language, {
    hour: "numeric", minute: "2-digit", hour12: true, numberingSystem: "latn", timeZone: "UTC",
  });
  const periods = [2, 14].map(hour => {
    const parts = format.formatToParts(Date.UTC(2024, 0, 1, hour, 30));
    const index = parts.findIndex(part => part.type === "dayPeriod");
    if (index < 0) throw Error("Unknown day period");
    const marker = escape(parts[index].value.normalize("NFKC").replace(/\p{Cf}/gu, ""));
    const digits = "(\\d{1,2})[:.](\\d{2})";
    const pattern = index < parts.findIndex(part => part.type === "hour")
      ? marker + "\\s*" + digits + "(?![\\d:])"
      : "(?<![\\d:])" + digits + "\\s*" + marker + "(?!\\p{L})";
    return { pattern: new RegExp(pattern, "giu"), period: hour < 12 ? "AM" : "PM" };
  });
  const zeroBased = format.resolvedOptions().hourCycle === "h11";
  return (value: string) => periods.reduce((text, { pattern, period }) =>
    text.replace(pattern, (_, hour, minute) => {
      // Some locales print zero instead of twelve at noon and midnight.
      const h = zeroBased && Number(hour) === 0 ? "12" : hour;
      return " " + h + ":" + minute + " " + period + " ";
    }), value);
}

// Normalize written calendar dates using the source locale's grammatical
// month forms and ordering. Never reinterpret an ambiguous numeric date.
// Only the verification copy changes. Printed spans stay in their language.
function calendarText(tag: string) {
  const language = new Intl.Locale(tag).baseName;
  const clocks = dayPeriods(language);
  const formatter = new Intl.DateTimeFormat(language, {
    day: "numeric", month: "long", year: "numeric", calendar: "gregory", timeZone: "UTC", numberingSystem: "latn",
  });
  const months = new Map<string, number>();
  for (let month = 1; month <= 12; month++) {
    const name = formatter.formatToParts(Date.UTC(2024, month - 1, 21)).find(p => p.type === "month")?.value;
    if (name) months.set(name.toLocaleLowerCase(language), month);
  }
  const parts = formatter.formatToParts(Date.UTC(2024, 0, 21)).map(({ type, value }) => {
    if (type === "month") return "(?<month>" + [...months.keys()].map(escape).join("|") + ")";
    if (type === "year") return "(?<year>\\d{4})";
    if (type === "day") return "(?<day>\\d{1,2})";
    return escape(value);
  });
  const written = new RegExp("(?<![\\p{L}\\d])" + parts.join("") + "(?![\\p{L}\\d])", "giu");
  return (value: string) => clocks(value.normalize("NFKC").replace(/\p{Cf}/gu, "")
    .replace(/\p{Decimal_Number}/gu, asciiDigit)).replace(written, (...args) => {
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
    // The chosen span must not cut off a period that changes the hour.
    const printed = at >= 0 && quotedClocks(normalize(choices[at]));
    if (from >= 0 && at >= from && at - from <= 3 && verified(label) && verified(clock) &&
        (pair ? !printed : printed && printed.length === 1 && printed[0] === value) &&
        value && (!marksEnd || value > start) && z.iso.time({ precision: -1 }).safeParse(value).success)
      additional = { label, time: value, marksEnd };
  }
  return { title, day, start, end, location: location || undefined, additional, note: verified(evidence.note) };
}
export type UploadEvent = NonNullable<ReturnType<typeof checkedUploadEvent>> & { heading?: string };

// An invitation speaks for its author ("my birthday") and rarely names them in
// the heading. Prefer the archive's title only if it adds a name or subject and
// every noun and number in it is printed in the file.
export function namedEvent(event: UploadEvent, stored: string | null | undefined, lines: { text: string }[]): UploadEvent {
  const title = stored?.trim();
  if (!title || title.length > 120 || !quotable(title)) return event;
  const words = (text: string) => text.normalize("NFC").match(/[\p{L}\p{M}]+|\p{N}+/gu) ?? [];
  const lower = (text: string) => words(text).map(word => word.toLocaleLowerCase("de"));
  const printed = new Set(lines.flatMap(line => lower(line.text)));
  const heading = new Set(lower(event.title));
  const named = words(title).filter(word => /^[\p{Lu}\p{N}]/u.test(word)).map(word => word.toLocaleLowerCase("de"));
  const has = (set: Set<string>, word: string) => set.has(word) || (word.endsWith("s") && set.has(word.slice(0, -1)));
  const numbers = [...heading].filter(word => /^\p{N}/u.test(word));
  if (!named.every(word => has(printed, word)) || named.every(word => has(heading, word)) ||
      numbers.some(word => !named.includes(word))) return event;
  return { ...event, title, heading: event.title };
}
