import "server-only";
import { z } from "zod";
import { berlinDay } from "@/lib/berlin-date";

export const hamburgCalendar = "https://www.hamburg.de/leben-in-hamburg/ferien-feiertage-termine-378818";
export const holidayRequest = z.strictObject({
  name: z.enum(["Herbstferien", "Sommerferien", "Frühjahrsferien", "Maiferien", "Weihnachtsferien"]),
  year: z.number().int().min(2000).max(2099).nullable(), write: z.boolean(),
});
export type HolidayRequest = z.infer<typeof holidayRequest>;

export const period = holidayRequest.omit({ write: true });
export type Period = z.infer<typeof period>;
export const schoolBreak = z.strictObject({
  purpose: z.enum(["dates","plan","preview","region"]),
  name: period.shape.name.nullable().describe("Official season. Null only to continue the last verified period or answer a pending location question."),
  year: period.shape.year.describe("Explicit start year, resolving relative years at the receipt date. Null if omitted."),
  region: z.enum(["hamburg","other","unspecified"]).describe("Region in CURRENT only. Any named region outside Hamburg is other. Do not infer the speaker's home."),
});
export type BreakPeriod = Period & {purpose:"dates"|"preview"|"plan"};
export type BreakRequest =
  | { purpose:"region"; region:"hamburg"|"other" }
  | (BreakPeriod & { region:z.infer<typeof schoolBreak>["region"] });

// A previous period has already been checked against the municipal source.
// Changing the region invalidates it. A new named season starts from scratch.
export function resolveBreak(input:z.infer<typeof schoolBreak>, previous?:Period, awaitingRegion?:boolean):BreakRequest | undefined {
  const {purpose, name, year, region} = input;
  if (purpose === "region")
    return awaitingRegion && !name && year === null && region !== "unspecified" ? {purpose,region} : undefined;
  if (name) return {purpose,name,year,region};
  if (!previous) return;
  return {purpose,name:previous.name,year:year ?? previous.year,region:region === "unspecified" ? "hamburg" : region};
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
