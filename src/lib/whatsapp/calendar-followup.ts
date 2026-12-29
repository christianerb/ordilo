import { draftDay } from "@/lib/agent/quick";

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

// Only whole, unambiguous corrections enter the local path. Leave other
// messages to the normal conversation router, including unrelated dates.
export function calendarFollowUp(text: string, received: string):
  ((preview: Preview) => CalendarChange | undefined) | undefined {
  const input = text.trim().replace(/[.!]+$/u, "").toLowerCase();
  const ack = /^genau(?:[., ]+(.+))?$/u.exec(input);
  if (ack) return preview => !ack[1] || preview.title.toLowerCase().includes(ack[1]) ? {} : undefined;

  const day = draftDay(text, received);
  if (day) return () => ({ day });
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
  const time = /^(?:(?:nein|nee|doch|korrektur)[, ]+)?(?:lieber |erst |besser )?(bis|ab|um|von)?\s*(?:ca\.? |etwa |gegen |ungefähr )?(halb )?(\d{1,2}|[a-züö]+)(?::(\d{2}))?(?:\s*Uhr)?(?: oder so| bitte)?$/iu.exec(input);
  if (!time) return;
  const [, prefix, half, token, minutes] = time;
  if (!prefix && !half && !minutes && !input.includes("uhr")) return;
  const word = hours.indexOf(token) + 1;
  if ((!word && !/^\d+$/u.test(token)) || (minutes && (word || half))) return;
  const key = prefix === "bis" ? "end" : "start";
  return preview => ({
    [key]: word || half
      ? spokenTime(word || Number(token), !!half, preview[key])
      : token.padStart(2, "0") + ":" + (minutes ?? "00"),
  });
}
