import "server-only";
import { z } from "zod";
import { nextBerlinMidnight, startOfBerlinDay } from "@/lib/berlin-date";
import { safeTitle } from "./read";

export const phoneConfig = () => {
  const key = process.env.ORDILO_CONNECT_KEY;
  if (key && /^[a-f0-9]{64}$/i.test(key)) return { key };
};
export const phoneLabel = (actor: string, binding: string) => JSON.stringify(["iphone", actor, binding]);
const event = z.strictObject({
  start: z.iso.datetime(), end: z.iso.datetime(), title: z.string().max(100), allDay: z.boolean(),
}).refine(row => row.start <= row.end);
export const snapshot = z.strictObject({
  from: z.iso.datetime(), until: z.iso.datetime(), events: event.array().max(80), incompleteFrom: z.iso.datetime().optional(),
}).refine(value => value.from < value.until &&
  Date.parse(value.until) - Date.parse(value.from) <= 9 * 86400000 &&
  value.events.every(e => e.start < value.until && e.end >= value.from));
const clock = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
const stamp = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });

export function phoneAgenda(payload: unknown, tomorrow: boolean, now: number) {
  const { data, synced } = z.strictObject({ data: snapshot, synced: z.number() }).parse(payload);
  const start = tomorrow ? nextBerlinMidnight(now) : startOfBerlinDay(now);
  const end = nextBerlinMidnight(start);
  if (now - synced >= 5 * 86400000 || start < Date.parse(data.from) || end > Date.parse(data.until))
    return "Öffne bitte Ordilo auf dem iPhone, um deinen Kalender zu aktualisieren.";
  if (data.incompleteFrom && Date.parse(data.incompleteFrom) < end)
    return "Für diesen Tag ist der Auszug unvollständig. Bitte schau direkt in deinen iPhone-Kalender.";
  const events = data.events.filter(e => Date.parse(e.start) < end &&
    (Date.parse(e.end) > start || Date.parse(e.start) >= start)).sort((a,b) => a.start.localeCompare(b.start));
  const label = "iPhone-Kalender " + (tomorrow ? "morgen" : "heute") + " · Stand " + stamp.format(synced);
  const lines = events.slice(0, 8).map(e => (e.allDay ? "Ganztägig" :
    Date.parse(e.start) < start ? "Läuft seit gestern oder früher" : clock.format(Date.parse(e.start))) + " · " + safeTitle(e.title));
  if (events.length > 8) lines.push("Weitere Termine im Kalender: " + (events.length - 8));
  return label + "\n" + (lines.join("\n") || "Keine Termine im gewählten Kalender.");
}
