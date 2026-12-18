import "server-only";
import {replyStyle} from "./voice";
import type {Preferences} from "./memory";
import { berlinDay, nextBerlinMidnight } from "@/lib/berlin-date";
import { familyEvents, conflictingTimes, type FamilyEvent } from "./family-events";
import { singleClockTime } from "./task-clock";
import { displayDate, displayTitle, taskTools, type TaskReads } from "./tasks";

export function briefingRequest(text: string, received: string) {
  const plan = planDay(text);
  return { day: briefingDay(text, received, plan ?? ""), planning: !!plan };
}

export function briefingDay(text: string, received: string, plan = planDay(text) ?? "") {
  if (plan) return berlinDay(new Date(plan === "morgen" ? nextBerlinMidnight(Date.parse(received)) : received));
  const request = /^(?:(?:hey )?ordilo,? )?(?:(?:zeig|gib) mir (?:bitte )?(?:den |das |meinen |mein )?)?(tagesüberblick|morgenbriefing|abendbriefing|briefing|was steht (?:bei uns )?(?:heute|morgen) an)(?: für (heute|morgen))?[.!?]*$/iu.exec(text.trim());
  if (!request) return;
  const topic = request[1].toLowerCase();
  if (topic.startsWith("was ") && request[2]) return;
  const tomorrow = request[2] ? request[2].toLowerCase() === "morgen" : topic.endsWith("morgen an") || topic === "abendbriefing";
  const time = Date.parse(received);
  return berlinDay(new Date(tomorrow ? nextBerlinMidnight(time) : time));
}

function planDay(text: string) {
  return /^(?:plan(?:e)? (?:mir )?(?:bitte )?(?:meinen |den )?tag|mach mir (?:bitte )?einen (?:tages)?plan)(?: für)? (heute|morgen)[.!?]*$/iu.exec(text.trim())?.[1].toLowerCase();
}

export const weekdays = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"];
export function routinesForDay(notes: string[], day: string) {
  const weekday = weekdays[new Date(day).getUTCDay()];
  return notes.filter(note => {
    const normalized = note.replace(/^[\p{L}-]+ (?:hat|geht) (?=\p{L}+s )/iu, "");
    const match = /^(?:routine: )?(?:jeden (\p{L}+)|(\p{L}+)s) (?:um )?(?:[01]?\d|2[0-3])(?::[0-5]\d(?: uhr)?| uhr) .+$/iu.exec(normalized);
    return match && (match[1] ?? match[2]).toLowerCase() === weekday;
  });
}

export async function dailyBriefing(day: string, reads: TaskReads, routines: string[], calendar?: () => Promise<string[] | { dates: string[]; events: FamilyEvent[] }>, planning = false, now = new Date(), preferences:Preferences={}) {
  const filter = { from: day, through: day, match: null };
  const [tasks, calendarResult] = await Promise.all([
    taskTools(reads, true).search(filter).catch(() => null),
    calendar?.().catch(() => null),
  ]);
  const dates = Array.isArray(calendarResult) || !calendarResult ? calendarResult : calendarResult.dates;
  if (planning && tasks) {
    tasks.visible.sort((a,b) => (singleClockTime(a.title) ?? "99").localeCompare(singleClockTime(b.title) ?? "99"));
  }
  const style=replyStyle(preferences);
  const title=style.direct || style.compact ? (planning?"Plan für den ":"Überblick für den ") :
    planning ? "Mein Vorschlag für den " : "Dein Überblick für den ";
  const lines = [style.warm && !style.compact ?
    "Am "+displayDate(day)+(planning?" würde ich so anfangen.":" steht bei euch Folgendes an.") :
    title + displayDate(day)];
  if (!tasks) lines.push("Deine Aufgaben konnte ich gerade nicht prüfen.");
  else if (!tasks.visible.length) lines.push("Für diesen Tag ist keine Aufgabe offen.");
  else {
    lines.push("", "Offene Aufgaben", ...tasks.visible.map((task, i) => (i + 1) + ". " + displayTitle(task.title)));
    if (tasks.more) lines.push("Es gibt noch weitere Aufgaben.");
  }
  if (routines.length) lines.push("", "Deine gemerkten Routinen", ...routines.slice(0,6).map(note => "• " + displayTitle(note)));
  if (routines.length > 6) lines.push("Weitere Routinen findest du in deinen Notizen.");
  lines.push("", dates === undefined ? "Den Kalender habe ich nicht geprüft." :
    dates === null ? "Den Kalender konnte ich gerade nicht lesen." :
    dates.includes(day) ? "Im Familienkalender steht mindestens ein Termin." : "Im Familienkalender steht kein Termin.");
  const slots = calendarResult && !Array.isArray(calendarResult) ? calendarResult.events : [];
  const events = familyEvents(day, tasks?.visible.map(task => task.title) ?? [], routines, slots);
  // Only surface actionable collisions. Keep the requested full day in the list.
  const today = berlinDay(now);
  const clock = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  const conflicts = conflictingTimes(events).filter(at => day > today || (day === today && at >= clock));
  if (conflicts.length) {
    const hint = "Um " + conflicts.join(" Uhr und um ") + " Uhr";
    lines.splice(1, 0, hint + " stehen mehrere Dinge gleichzeitig an. " +
      (planning ? "Das würde ich zuerst klären." : style.direct?"Welche Uhrzeit ist flexibel?":"Was davon könnt ihr verschieben?"));
  }
  if (planning) {
    if (!conflicts.length && tasks?.visible.length) {
      const first = tasks.visible.findIndex(task => !singleClockTime(task.title));
      if (first >= 0) lines.push("Bei Aufgabe " + (first+1) + " erkenne ich keine eindeutige Uhrzeit. Sag mir zum Verschieben bitte die Nummer und den neuen Tag.");
      else lines.push("Die Aufgaben sind nach Uhrzeit sortiert. Soll ich eine davon verschieben?");
    }
    lines.push("Ich habe noch nichts geändert.");
  }
  return { text: lines.join("\n"), refs: tasks ? { ...tasks, filter } : undefined };
}
