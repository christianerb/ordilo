import "server-only";
import { z } from "zod";
import { berlinDay } from "@/lib/berlin-date";

export const hamburgCalendar = "https://www.hamburg.de/leben-in-hamburg/ferien-feiertage-termine-378818";
const season = /\b(?:schul[ -]?)?(herbst|sommer|frühjahrs|mai|weihnachts)ferien\b/giu;
export const holidayRequest = z.strictObject({
  name: z.enum(["Herbstferien", "Sommerferien", "Frühjahrsferien", "Maiferien", "Weihnachtsferien"]),
  year: z.number().int().min(2000).max(2099).nullable(), write: z.boolean(),
});
export type HolidayRequest = z.infer<typeof holidayRequest>;

export function holidayIntent(text: string, received: string) {
  const matches = [...text.matchAll(season)];
  if (!matches.length) return;
  const years = [...text.matchAll(/\b20\d\d\b/g)];
  if (new Set(matches.map(match => match[1].toLowerCase())).size !== 1 || years.length > 1 || /\b(?:löschen|lösch|entfern\w*|verschieb\w*|nicht|jedes|jährlich|erinner\w*|aufgabe|urlaub)\b/i.test(text))
    return { question: "Ich kann einen Ferienzeitraum nachschlagen. Welche Ferien und welches Jahr meinst du genau?" };
  const year = Number(berlinDay(new Date(received)).slice(0, 4));
  const month = matches[0][1].toLowerCase();
  const request = holidayRequest.parse({
    name: month[0].toUpperCase() + month.slice(1) + "ferien",
    year: years.length ? Number(years[0][0]) : /nächstes jahr|nächsten jahr/i.test(text) ? year + 1 :
      /dieses jahr|diesem jahr/i.test(text) ? year : null,
    write: /\b(?:trag(?:e|en)?|eintragen|einplanen|plan|plane|hinzufügen|kalender ein|leg|lege|speicher|speichere)\b/i.test(text),
  });
  const withoutCalendar = text.replace(/\b(?:in|für) (?:meinen|unseren|den|meinem|unserem|dem) (?:familien)?kalender\b/giu, " ");
  const city = /\b(?:in|für|aus)\s+(?!die\b|den\b|uns\b|unser\w*\b|mich\b|das\b|dies\w*\b|nächst\w*\b)(\p{L}+)/iu.exec(withoutCalendar)?.[1]?.toLowerCase();
  const other = (city && city !== "hamburg") || /\b(?:Bayern|Berlin|Bremen|Hessen|Sachsen|NRW|Brandenburg|Niedersachsen|Thüringen|Saarland|Schleswig|Westfalen|Pfalz|Mecklenburg|Württemberg|Lübeck|München|Köln)\b/i.test(text);
  return { request, hamburg: !other && /\bHamburg(?:er)?\b/i.test(text), other: !!other };
}

export function knownHamburg(notes: string[]) {
  const places = notes.filter(n => /^(?:wir (?:sind|wohnen|leben) in|ich (?:wohne|lebe) in|wohnort:|bundesland:)\s+/i.test(n));
  return places.length > 0 && places.every(n => /\sHamburg[.!]?$/i.test(n));
}

function iso(day: string) {
  return z.iso.date().safeParse(day.split(".").reverse().join("-")).data;
}

// Parse only labeled cells. Never turn arbitrary page text into commands.
export function findHoliday(html: string, request: HolidayRequest, today: string) {
  const ranges = new Map<string, { start: string; end: string }>();
  for (const cell of html.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)) {
    const label = cell[1].replace(/<[^>]*>|&nbsp;|&#160;/g, " ").replace(/\s+/g, " ").trim();
    if (!label.startsWith(request.name + ":") && !label.startsWith(request.name + " ")) continue;
    const dates = label.match(/\d{2}\.\d{2}\.20\d{2}/g);
    if (!dates || dates.length !== 2 || !label.includes(" bis ")) continue;
    const start = iso(dates[0]), end = iso(dates[1]);
    if (!start || !end || start > end || Date.parse(end) - Date.parse(start) > 55 * 86400000) continue;
    if (request.year ? !start.startsWith(String(request.year)) : end < today) continue;
    ranges.set(start + end, { start, end });
  }
  const sorted = [...ranges.values()].sort((a, b) => a.start.localeCompare(b.start));
  if (sorted.length > 1 && sorted[0].start.slice(0, 4) === sorted[1].start.slice(0, 4)) return;
  return sorted[0];
}

export async function researchHamburg(request: HolidayRequest, received: string) {
  const response = await fetch(hamburgCalendar, { redirect: "error", signal: AbortSignal.timeout(6000),
    next: { revalidate: 3600 } });
  if (!response.ok) return;
  return findHoliday(await response.text(), request, berlinDay(new Date(received)));
}
