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
const metadata = /(?:^|\s)(?:rechnungsdatum|ausstellungsdatum|invoice date|date of issue|issued on|fecha de (?:emisión|factura)|date de (?:facture|la facture)|data (?:di emissione|fattura|de emissão)|factuurdatum)\s*:?\s*$/iu;
const nonEvent = /(?:^|\s)(?:erstellt|ausgestellt|gebucht|bezahlt|geboren|versandt|bezahlen|fällig|nicht|due|paid|issued|sent|dated|not|émis|émise|pagado|emitida)\s+(?:am|on|le|el|il|op)\s*$/iu;
const event = /(?:^|\s)(?:am|termin|datum|on|event date|appointment|le|rendez-vous|el|fecha|il|data|dia|op)\s*:?\s*$/iu;
const alternatives = /\b(?:oder|alternativ|wahlweise|bzw|stattdessen|or|alternatively|instead|ou|soit|o|oppure|ofwel)\b/iu;

function iso(m: RegExpMatchArray) {
  return z.iso.date().safeParse([m[3], m[2].padStart(2, "0"), m[1].padStart(2, "0")].join("-")).data;
}

export function deadline(text: string) {
  const input = numericDates(text);
  for (const match of input.matchAll(datePattern))
    if (due.test(input.slice(0, match.index))) return iso(match);
}

const timeToken = /(?<![\d:])(\d{1,2})(?:(?::|h)(\d{2})(?![\d:])\s*(?:(?:uhr|hrs?|h|[ap]\.?m\.?)(?!\p{L}))?|\s*(?:uhr|h|[ap]\.?m\.?)(?!\p{L})|(?=\s*(?:bis|to|until|[-–—])\s*\d{1,2}(?::\d{2})?\s*(?:uhr|h|[ap]\.?m\.?)(?!\p{L})))/giu;
const rangeSeparator = /^\s*(?:bis(?: um)?|to|until|[-–—]|a|al|à|às|alle|tot)\s*$/iu;
const timePrefix = /^[\s,]*(?:(?:um|von|ab|at|from|de|à|a las|de las|dalle|alle|das|às|van)\s*)?$/iu;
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

// No time and a time we cannot parse are different states. Check what
// remains after removing validated numeric tokens, including separate lines.
const clockHint = /(?:^|[^\p{L}])(?:uhr|o[’']clock|noon|midnight|midday|mittag|mitternacht|midi|minuit|mediodía|medianoche|mezzogiorno|mezzanotte|meio-dia|meia-noite|halb|viertel (?:nach|vor)|half past|quarter (?:to|past)|heures?)(?!\p{L})/iu;
const introducedTime = /(?:^|\s)(?:um|gegen|von|ab|at|from|around|vers|à|a las|dalle|alle|às)\s+(?:\d{1,2}|eins?|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|huit|ocho|otto|oito)\b/iu;
export function unparsedDocumentTime(lines: { text: string }[]) {
  return lines.some(({ text }) => {
    const rest = numericDates(text).replace(datePattern, " ")
      .replace(/\b\d+\s+(?:von|of|sur|de|di)\s+\d+\b/giu, " ")
      .replace(timeToken, " ");
    return clockHint.test(rest) || introducedTime.test(rest) || /\d\s*[:h]\s*\d/iu.test(rest);
  });
}

export type DocumentDate = { day: string; time: string; end?: string };

// A range is a single interval only when the separator connects its two
// endpoints. Neither an unrelated time nor an alternative is an end time.
export function resolveDocumentDate(lines: { text: string; page?: number | null }[], calendar: boolean): DocumentDate | undefined {
  if (calendar && unparsedDocumentTime(lines)) return;
  const candidates = new Map<string, DocumentDate>();
  let totalTimes = 0;
  let attachedTimes = 0;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    let input = numericDates(line.text);
    const next = lines[index + 1];
    // OCR can separate a labelled field or split a range at the dot in
    // "p.m.". Only join adjacent parts of the same field on the same page.
    if (calendar && next && line.page === next.page) {
      if (/\d{4}[.,]?$/u.test(input) && /^(?:uhrzeit|zeit|time|heure|hora|orario)\s*:\s*\d/iu.test(next.text)) {
        input = input.replace(/[.,]$/u, "") + " " + next.text.replace(/^[^:]+:\s*/u, "");
        index++;
      } else if (/\d\s*[ap]\.?m\.$/iu.test(input) && /^(?:to|until|[-–—])\s*\d/iu.test(next.text)) {
        input += " " + next.text;
        index++;
      }
    }
    const matches = [...input.matchAll(datePattern)];
    const rest = input.replace(datePattern, "");
    if (/\b\d{1,2}\.\d{1,2}\.|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/u.test(rest)) return;
    if (alternatives.test(input) && (/\d/u.test(input) || /^(?:oder|alternativ|wahlweise|bzw|stattdessen|or|alternatively|instead)\b/iu.test(input))) return;
    const times = [...input.matchAll(timeToken)];
    totalTimes += times.length;
    for (const match of matches) {
      const prefix = input.slice(0, match.index);
      const day = iso(match);
      if (!day) return;
      if (metadata.test(prefix)) continue;
      if (calendar ? !event.test(prefix) || nonEvent.test(prefix) || due.test(prefix) : !due.test(prefix)) return;
      const result: DocumentDate = { day, time: "" };
      if (calendar) {
        if (times.length) {
          const [first, second] = times;
          if (times.length > 2 || !timePrefix.test(input.slice(match.index + match[0].length, first.index))
            || first.index < match.index) return;
          const start = clock(first, second);
          if (!start) return;
          result.time = start;
          if (!second && /^\s*(?:bis|to|until|[-–—])\s*\d/iu.test(input.slice(first.index + first[0].length))) return;
          if (second) {
            const end = clock(second, first);
            if (!end || end <= start || !rangeSeparator.test(input.slice(first.index + first[0].length, second.index))) return;
            result.end = end;
          }
          attachedTimes += times.length;
        }
      }
      candidates.set(JSON.stringify(result), result);
    }
  }
  if (candidates.size !== 1 || (calendar && attachedTimes !== totalTimes)) return;
  return [...candidates.values()][0];
}
