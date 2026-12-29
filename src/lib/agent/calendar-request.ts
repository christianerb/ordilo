import { z } from "zod";
import { nextWeekday } from "./date-math";
import { berlinDay, weekdays } from "@/lib/berlin-date";
import { calendarTask } from "./contracts";

export function parseGermanCalendarDate(value: string, now: string): string {
  const lower = value.trim().toLowerCase();
  const dayName = lower.replace(/^übernächsten?\s+/u, "");
  const weekday = weekdays.indexOf(dayName);
  if (weekday >= 0) return nextWeekday(weekday, Date.parse(now), lower === dayName ? 0 : 1);
  const today = berlinDay(new Date(now));
  if (lower === "heute") return today;
  if (lower === "morgen") return new Date(Date.parse(today + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);
  if (lower === "übermorgen") return new Date(Date.parse(today + "T00:00:00Z") + 2 * 86400000).toISOString().slice(0, 10);
  const full = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(lower);
  if (full) {
    const candidate = `${full[3]}-${full[2].padStart(2, "0")}-${full[1].padStart(2, "0")}`;
    return z.iso.date().safeParse(candidate).success ? candidate : "";
  }
  const short = /^(\d{1,2})\.(\d{1,2})\.?$/.exec(lower);
  if (short) {
    const year = Number(today.slice(0, 4));
    const md = `${short[2].padStart(2, "0")}-${short[1].padStart(2, "0")}`;
    // Advance up to 4 years to handle both already-passed dates and Feb 29 leap years.
    for (let offset = 0; offset <= 4; offset++) {
      const candidate = `${year + offset}-${md}`;
      if (z.iso.date().safeParse(candidate).success && candidate >= today) return candidate;
    }
    return "";
  }
  return "";
}

export function calendarDates(text: string) {
  return [...text.matchAll(/(?<![\p{L}\d.])(?:heute|morgen|übermorgen|(?:übernächsten?\s+)?(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)|\d{1,2}\.\d{1,2}(?:\.\d{4}|\.)?)(?![\p{L}\d]|\.\d)/giu)];
}

// Apply the same guard to direct, mixed and model-assisted requests.
// Never consume only the weekday, leaving a modifier in the title.
export function unsupportedCalendarDate(text: string) {
  const rest = text.replace(/(?<!\p{L})übernächsten?\s+(?=montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)/giu, "");
  return /(?<!\p{L})(?:übernächste|nächste|(?:vor)?letzte|kommende|diese|vergangene)[nmrse]?\s+(?:\p{L}*tag|mittwoch|woche|monat|jahr)\b|\bin \S+ (?:tagen?|wochen?|monaten?)\b/iu.test(rest);
}

const taskBoundary = /(?:\s+(?:und|&)\s+|[;,]\s*)(?:(?:mache?|lege?|erstelle?)\s+(?:(?:mir|bitte|noch|auch)\s+){0,3})?(?:eine\s+)?aufgabe\b/iu;

export function hasCalendarTask(text: string) {
  return taskBoundary.test(text);
}

export function birthdayAside(subject: string, text: string) {
  return /geburtstag/iu.test(subject) &&
    /^am \d{1,2}\.\d{1,2}(?:\.\d{4}|\.)? ist (?:auch )?[\p{L} '-]+ geburtstag[.!]?$/iu.test(text.trim());
}

// Split before extracting dates. Never let a task deadline become the event day.
// An unparseable second clause is still a boundary, so callers can ask for help.
export function splitCalendarTask(text: string, received: string) {
  // The fragment reader may have joined an immediate birthday aside.
  // Its date belongs to neither action and must stay out of the task title.
  const newline = text.lastIndexOf("\n");
  if (newline >= 0 && birthdayAside(text.slice(0, newline), text.slice(newline + 1)))
    text = text.slice(0, newline);
  const match = taskBoundary.exec(text);
  if (!match) return;
  const eventText = text.slice(0, match.index).trim();
  const request = text.slice(match.index).replace(/^(?:\s*(?:und|&|[;,])\s*)/iu, "").trim();
  const clause = text.slice(match.index + match[0].length).trim();
  const dates = calendarDates(clause);
  const eventDates = calendarDates(eventText);
  const day = eventDates.length === 1 ? parseGermanCalendarDate(eventDates[0][0], received) : undefined;
  if (eventDates.length > 1 || day === "" || dates.length > 1 || hasCalendarTask(clause) ||
      /\b(?:nicht|keine?|stattdessen|oder)\b/iu.test(text) || clause.includes("\n"))
    return { eventText };
  if (unsupportedCalendarDate(text)) return { eventText };
  const date = dates[0];
  const due = date ? parseGermanCalendarDate(date[0], received) : null;
  let title = clause;
  if (date) {
    const before = clause.slice(0, date.index).replace(/\b(?:am|für|bis(?: zum)?)\s+$/iu, "");
    title = before + " " + clause.slice(date.index + date[0].length);
  }
  title = title.replace(/^[,:\s]*(?:dass ich\s+)?/iu, "").trim().replace(/[.!?]+$/u, "")
    .replace(/\s+(?:muss|soll)$/iu, "").replace(/\s+/gu, " ").trim();
  if (/^lege? /iu.test(request)) title = title.replace(/ an$/iu, "");
  if (/\b(?:bis|fällig|frist|wochenende)\b|\bam \d|\b\d{1,2}[./]\d|\b\d{1,2}\. *\p{L}/iu.test(title))
    return { eventText };
  const task = calendarTask.safeParse({ title: title.charAt(0).toUpperCase() + title.slice(1), due, request });
  return { eventText, day, task: task.success ? task.data : undefined };
}
