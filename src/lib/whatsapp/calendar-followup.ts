import { draftDay } from "@/lib/agent/quick";
import { berlinDay, weekdays } from "@/lib/berlin-date";

type Preview = { location?: string; title: string; day: string; start: string | null; end: string | null };
export type CalendarChange = { [K in keyof Preview]?: string | null };

const hours = ["eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf"];

// Resolve spoken twelve-hour times only close to the corresponding endpoint.
// Explicit numeric times always use the 24-hour clock.
function spokenTime(hour: number, half: boolean, reference: string | null) {
  if (!reference || hour < 1 || hour > 12) return "";
  const [h, m] = reference.split(":").map(Number);
  const base = (hour - Number(half)) % 12;
  const minute = half ? 30 : 0;
  const value = [base, base + 12].find(candidate => Math.abs((candidate - h) * 60 + minute - m) <= 240);
  return value === undefined ? "" : String(value).padStart(2, "0") + (half ? ":30" : ":00");
}

// A bare weekday belongs to the week (Monday to Sunday) of the preview. Once
// that day has passed, it can only mean the next one from today on.
function weekdayNear(weekday: number, preview: string, today: string) {
  const day = new Date(preview);
  day.setUTCDate(day.getUTCDate() + (weekday + 6) % 7 - (day.getUTCDay() + 6) % 7);
  const near = day.toISOString().slice(0, 10);
  if (near >= today) return near;
  const next = new Date(today);
  next.setUTCDate(next.getUTCDate() + (weekday - next.getUTCDay() + 7) % 7);
  return next.toISOString().slice(0, 10);
}

// Only whole, unambiguous corrections enter the local path. Leave other
// messages to the normal conversation router, including unrelated dates.
export function calendarFollowUp(text: string, received: string):
  ((preview: Preview) => CalendarChange | undefined) | undefined {
  const input = text.trim().replace(/[.!]+$/u, "").toLowerCase();
  const ack = /^genau(?:[., ]+(.+))?$/u.exec(input);
  if (ack) return preview => !ack[1] || preview.title.toLowerCase().includes(ack[1]) ? {} : undefined;

  const day = draftDay(text, received);
  if (day) {
    const weekday = weekdays.findIndex(name => input.includes(name));
    if (weekday < 0) return () => ({ day });
    return preview => ({ day: weekdayNear(weekday, preview.day, berlinDay(new Date(received))) });
  }
  const offset = /^(?:doch )?(?:einen|1) tag (später|früher)$/u.exec(input);
  if (offset) return preview => {
    const date = new Date(preview.day);
    date.setUTCDate(date.getUTCDate() + (offset[1] === "später" ? 1 : -1));
    return { day: date.toISOString().slice(0, 10) };
  };
  const range = /^(?:doch |lieber )?(?:von )?(\d{1,2})(?::(\d{2}))?(?: uhr)?\s*(?:bis|[-–—])\s*(\d{1,2})(?::(\d{2}))?(?: uhr)?(?: oder so| bitte)?$/u.exec(input);
  if (range) return () => ({
    start: range[1].padStart(2, "0") + ":" + (range[2] ?? "00"),
    end: range[3].padStart(2, "0") + ":" + (range[4] ?? "00"),
  });
  const time = /^(?:(?:nein|nee|doch|korrektur)[, ]+)?(lieber |erst |besser )?(bis|ab|um|von)?\s*(?:ca\.? |etwa |gegen |ungefähr )?(halb )?(\d{1,2}|[a-züö]+)(?::(\d{2}))?(?:\s*Uhr)?(?: oder so| bitte)?$/iu.exec(input);
  if (!time) return;
  const [, wording, prefix, half, token, minutes] = time;
  if (!prefix && !half && !minutes && !input.includes("uhr")) return;
  const word = hours.indexOf(token) + 1;
  if ((!word && !/^\d+$/u.test(token)) || (minutes && (word || half))) return;
  const key = prefix === "bis" ? "end" : "start";
  return preview => {
    const value = word || half
      ? spokenTime(word || Number(token), !!half, preview[key])
      : token.padStart(2, "0") + ":" + (minutes ?? "00");
    // "erst" and "ab" say that it begins later, not that the end moves too.
    const keepsEnd = key === "start" && (prefix === "ab" || wording === "erst ") && !!preview.end && value < preview.end;
    return { [key]: value, ...(keepsEnd && { end: preview.end }) };
  };
}
