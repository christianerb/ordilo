import { collision, handoff } from "./coordination";
import "server-only";
import {replyStyle} from "./voice";
import type {Preferences} from "./memory";
import { berlinDay, nextBerlinMidnight, weekdays } from "@/lib/berlin-date";
import type { CalendarDayEntry } from "./availability";
import { familyEvents, conflictingTimes, type FamilyEvent } from "./family-events";
import { singleClockTime } from "./task-clock";
import { displayDate, displayTitle, taskTools, type TaskReads } from "./tasks";

export type BriefingBirthday = { name: string; age?: number };
export type BriefingPlan = { person?: string; statement: string };
export type BriefingExtras = {
  calendarReminders?: (titles: string[]) => string[];
  coordinate?: boolean;
  birthdays?: BriefingBirthday[];
  plans?: BriefingPlan[];
  resolveTaskAssignees?: (taskIds: readonly string[]) => Promise<ReadonlyMap<string, string>>;
};

function offsetBerlinDay(received: string, offset: number) {
  let time = Date.parse(received);
  for (let i = 0; i < offset; i++) time = nextBerlinMidnight(time);
  return berlinDay(new Date(time));
}

function dayOffset(word?: string) {
  const lower = word?.toLowerCase();
  if (lower === "morgen") return 1;
  if (lower === "übermorgen") return 2;
  return 0;
}

export function briefingRequest(text: string, received: string) {
  const plan = planDay(text);
  return { day: briefingDay(text, received, plan ?? ""), planning: !!plan };
}

export function briefingDay(text: string, received: string, plan = planDay(text) ?? "") {
  if (plan) return offsetBerlinDay(received, dayOffset(plan));
  const trimmed = text.trim();
  const request = /^(?:(?:hey )?ordilo,? )?(?:(?:zeig|gib) mir (?:bitte )?(?:den |das |meinen |mein )?)?(tagesüberblick|morgenbriefing|abendbriefing|briefing|überblick|tagesplan|was (?:steht|liegt) (?:bei uns )?(?:heute|morgen|übermorgen) an|was ist (?:bei uns )?(?:heute|morgen|übermorgen) los|wie sieht (?:(?:mein|unser|der) tag(?: (?:heute|morgen|übermorgen))?|(?:heute|morgen|übermorgen)) aus)(?: (?:für )?(heute|morgen|übermorgen))?[.!?]*$/iu.exec(trimmed);
  if (!request) return;
  const topic = request[1].toLowerCase();
  const trailing = request[2]?.toLowerCase();
  if ((topic.startsWith("was ") || topic.startsWith("wie ")) && trailing) return;
  if ((topic === "überblick" || topic === "tagesplan") && !trailing) return;
  if (trailing) return offsetBerlinDay(received, dayOffset(trailing));
  const embedded = /(?:^|\s)(heute|morgen|übermorgen)(?=$|\s)/iu.exec(topic)?.[1];
  if (embedded) return offsetBerlinDay(received, dayOffset(embedded));
  return offsetBerlinDay(received, topic === "abendbriefing" ? 1 : 0);
}

function planDay(text: string) {
  return /^(?:plan(?:e)? (?:mir )?(?:bitte )?(?:meinen |den )?tag|mach mir (?:bitte )?einen (?:tages)?plan)(?: für)? (heute|morgen|übermorgen)[.!?]*$/iu.exec(text.trim())?.[1].toLowerCase();
}

export function weeklyBriefingRequest(text: string, received: string) {
  const match = /^(?:(?:hey )?ordilo,? )?(?:(?:zeig|gib) mir (?:bitte )?(?:den |die |meinen |meine |unseren |unsere )?(?:wochenüberblick|wochenplan|(?:(diese|nächste) )?woche)|wochenüberblick|wochenplan|(?:was (?:steht|liegt) (?:bei uns )?|was ist (?:bei uns )?)(diese|nächste) woche (?:an|los)|wie sieht (?:meine|unsere|die) (?:(nächste) )?woche aus)(?: (?:für )?(diese|nächste) woche)?[.!?]*$/iu.exec(text.trim());
  if (!match) return;
  const when = (match[1] ?? match[2] ?? match[3] ?? match[4])?.toLowerCase();
  const today = berlinDay(new Date(received));
  const todayMs = Date.parse(today + "T00:00:00Z");
  if (!Number.isFinite(todayMs)) return;
  const nextWeek = when === "nächste";
  let startMs = todayMs;
  if (nextWeek) {
    // Advance to next Monday (UTC weekday: 0=Sun, 1=Mon, ..., 6=Sat).
    const weekday = new Date(todayMs).getUTCDay();
    const daysToMonday = weekday === 0 ? 1 : 8 - weekday;
    startMs = todayMs + daysToMonday * 86400000;
  }
  const startDay = new Date(startMs).toISOString().slice(0, 10);
  const endDay = new Date(startMs + 6 * 86400000).toISOString().slice(0, 10);
  return { startDay, endDay, nextWeek };
}

export function birthdaysOnDay(
  members: ReadonlyArray<{ name: string; birthdate: string | null }>,
  day: string,
): BriefingBirthday[] {
  const monthDay = day.slice(5);
  const year = Number(day.slice(0, 4));
  const matches: BriefingBirthday[] = [];
  for (const member of members) {
    if (!member.birthdate || member.birthdate.slice(5) !== monthDay) continue;
    const birthYear = Number(member.birthdate.slice(0, 4));
    const age = Number.isInteger(birthYear) && birthYear > 1900 && birthYear < year && year - birthYear <= 130
      ? year - birthYear
      : undefined;
    matches.push({ name: member.name, ...(age !== undefined ? { age } : {}) });
  }
  return matches;
}

function formatBirthday(b: BriefingBirthday) {
  return b.age !== undefined
    ? `${displayTitle(b.name)} wird ${b.age}!`
    : `${displayTitle(b.name)} hat Geburtstag.`;
}

function formatPlan(p: BriefingPlan) {
  const statement = displayTitle(p.statement);
  return p.person ? `${displayTitle(p.person)} · ${statement}` : statement;
}

export { weekdays } from "@/lib/berlin-date";
const shortWeekdays = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

export function routinesForDay(notes: string[], day: string) {
  const weekday = weekdays[new Date(day).getUTCDay()];
  return notes.filter(note => {
    const normalized = note.replace(/^[\p{L}-]+ (?:hat|geht) (?=\p{L}+s )/iu, "");
    const match = /^(?:routine: )?(?:jeden (\p{L}+)|(\p{L}+)s) (?:um )?(?:[01]?\d|2[0-3])(?::[0-5]\d(?: uhr)?| uhr) .+$/iu.exec(normalized);
    return match && (match[1] ?? match[2]).toLowerCase() === weekday;
  });
}

function formatCalendarEntry(entry: CalendarDayEntry) {
  const title = displayTitle(entry.title);
  if (entry.allDay || !entry.start || !entry.end) return `Ganztägig · ${title}`;
  return `${entry.start}–${entry.end} Uhr · ${title}`;
}

export async function dailyBriefing(
  day: string,
  reads: TaskReads,
  routines: string[],
  calendar?: () => Promise<string[] | { dates: string[]; events: FamilyEvent[]; entries?: CalendarDayEntry[] }>,
  planning = false,
  now = new Date(),
  preferences: Preferences = {},
  extras?: BriefingExtras,
) {
  const filter = { from: day, through: day, match: null };
  const [tasks, calendarResult] = await Promise.all([
    taskTools(reads, true).search(filter).catch(() => null),
    calendar?.().catch(() => null),
  ]);
  const dates = Array.isArray(calendarResult) || !calendarResult ? calendarResult : calendarResult.dates;
  const calendarEntries = calendarResult && !Array.isArray(calendarResult) ? calendarResult.entries : undefined;
  if (planning && tasks) {
    tasks.visible.sort((a,b) => (singleClockTime(a.title) ?? "99").localeCompare(singleClockTime(b.title) ?? "99"));
  }
  const style=replyStyle(preferences);
  const title=style.direct || style.compact ? (planning?"Plan für den ":"Überblick für den ") :
    planning ? "Mein Vorschlag für den " : "Dein Überblick für den ";
  const lines = [style.warm && !style.compact ?
    "Am "+displayDate(day)+(planning?" würde ich so anfangen.":" steht bei euch Folgendes an.") :
    title + displayDate(day)];
  if (extras?.calendarReminders) {
    const reminders = extras.calendarReminders((calendarEntries ?? []).map(item => item.title));
    if (reminders.length) lines.push("", "Deine Erinnerungen", ...reminders.map(value => "• " + value));
  }
  if (extras?.birthdays?.length) {
    lines.push("", "Geburtstage", ...extras.birthdays.slice(0, 6).map(b => "• " + formatBirthday(b)));
  }
  const taskAssignees = tasks?.visible.length && extras?.resolveTaskAssignees
    ? await extras.resolveTaskAssignees(tasks.visible.map(t => t.id)).catch(() => new Map<string, string>())
    : undefined;
  if (!tasks) lines.push("Deine Aufgaben konnte ich gerade nicht prüfen.");
  else if (!tasks.visible.length) lines.push("Für diesen Tag ist keine Aufgabe offen.");
  else {
    lines.push("", "Offene Aufgaben", ...tasks.visible.map((task, i) => {
      const owner = taskAssignees?.get(task.id);
      return (i + 1) + ". " + displayTitle(task.title) + (owner ? " · " + displayTitle(owner) : "");
    }));
    if (tasks.more) lines.push("Es gibt noch weitere Aufgaben.");
    if (extras?.coordinate && taskAssignees) {
      const pickup = handoff(tasks.visible, taskAssignees);
      if (pickup) lines.push(pickup);
    }
  }
  if (routines.length) lines.push("", "Deine gemerkten Routinen", ...routines.slice(0,6).map(note => "• " + displayTitle(note)));
  if (routines.length > 6) lines.push("Weitere Routinen findest du in deinen Notizen.");
  if (dates === undefined) {
    lines.push("", "Den Kalender habe ich nicht geprüft.");
  } else if (dates === null) {
    lines.push("", "Den Kalender konnte ich gerade nicht lesen.");
  } else if (calendarEntries?.length) {
    lines.push("", "Im Familienkalender", ...calendarEntries.slice(0, 6).map(entry => "• " + formatCalendarEntry(entry)));
    if (calendarEntries.length > 6) lines.push("Weitere Termine findest du im Familienkalender.");
  } else {
    lines.push("", dates.includes(day) ? "Im Familienkalender steht mindestens ein Termin." : "Im Familienkalender steht kein Termin.");
  }
  if (extras?.plans?.length) {
    lines.push("", "Eure gemerkten Pläne", ...extras.plans.slice(0, 3).map(p => "• " + formatPlan(p)));
  }
  const slots = calendarResult && !Array.isArray(calendarResult) ? calendarResult.events : [];
  const events = familyEvents(day, tasks?.visible.map(task => task.title) ?? [], routines, slots);
  // Only surface actionable collisions. Keep the requested full day in the list.
  const today = berlinDay(now);
  const clock = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  const conflicts = conflictingTimes(events).filter(at => day > today || (day === today && at >= clock));
  if (conflicts.length) {
    const detail = collision(conflicts[0], [...(tasks?.visible.map(t => t.title) ?? []), ...routines.slice(0, 6)], calendarEntries?.slice(0, 6) ?? []);
    if (detail && conflicts.length > 1) lines.splice(1, 0, "Um " + conflicts[0] + " Uhr überschneiden sich " + detail + ".");
    const hint = "Um " + conflicts.join(" Uhr und um ") + " Uhr";
    const summary = detail && conflicts.length === 1 ? hint + " stehen gleichzeitig " + detail + " an." : hint + " stehen mehrere Dinge gleichzeitig an.";
    lines.splice(1, 0, summary + " " +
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

function shortDate(day: string) {
  const [, month, date] = day.split("-");
  return `${date}.${month}.`;
}

export async function weeklyBriefing(
  startDay: string,
  endDay: string,
  reads: TaskReads,
  routinesByDay: Record<string, string[]>,
  calendarBusy?: () => Promise<string[] | Record<string, CalendarDayEntry[]>>,
  extras?: {
    birthdaysByDay?: Record<string, BriefingBirthday[]>;
    plans?: BriefingPlan[];
    resolveTaskAssignees?: (taskIds: readonly string[]) => Promise<ReadonlyMap<string, string>>;
  },
  preferences: Preferences = {},
) {
  const filter = { from: startDay, through: endDay, match: null };
  const [tasks, busyDates] = await Promise.all([
    taskTools(reads, true).search(filter).catch(() => null),
    calendarBusy?.().catch(() => null),
  ]);
  const style = replyStyle(preferences);
  const rangeLabel = `${shortDate(startDay)} – ${shortDate(endDay)}`;
  const header = style.direct || style.compact
    ? `Wochenüberblick (${rangeLabel})`
    : `Dein Wochenüberblick (${rangeLabel})`;
  const lines = [header];
  if (!tasks) lines.push("Deine Aufgaben konnte ich gerade nicht prüfen.");
  if (busyDates === null) lines.push("Den Kalender konnte ich gerade nicht lesen.");

  const busySet = new Set(Array.isArray(busyDates) ? busyDates : Object.keys(busyDates ?? {}));
  const entriesByDay = busyDates && !Array.isArray(busyDates) ? busyDates : undefined;
  const startMs = Date.parse(startDay + "T00:00:00Z");
  const endMs = Date.parse(endDay + "T00:00:00Z");
  const visible = tasks?.visible ?? [];
  const taskAssignees = visible.length && extras?.resolveTaskAssignees
    ? await extras.resolveTaskAssignees(visible.map(t => t.id)).catch(() => new Map<string, string>())
    : undefined;
  const taskIndex = new Map<string, number>();
  visible.forEach((task, i) => taskIndex.set(task.id, i + 1));

  let activeDays = 0;
  for (let ms = startMs; ms <= endMs; ms += 86400000) {
    const day = new Date(ms).toISOString().slice(0, 10);
    const dayTasks = visible.filter(task => task.due_date === day);
    const dayRoutines = routinesByDay[day] ?? [];
    const dayBirthdays = extras?.birthdaysByDay?.[day] ?? [];
    const dayCalEntries = entriesByDay?.[day] ?? [];
    const hasCal = dayCalEntries.length > 0 || busySet.has(day);
    if (!dayTasks.length && !dayRoutines.length && !dayBirthdays.length && !hasCal) continue;
    activeDays++;
    const label = `${shortWeekdays[new Date(ms).getUTCDay()]}, ${shortDate(day)}`;
    lines.push("", label);
    for (const birthday of dayBirthdays.slice(0, 4)) lines.push("• Geburtstag: " + formatBirthday(birthday));
    for (const task of dayTasks) {
      const owner = taskAssignees?.get(task.id);
      lines.push(`${taskIndex.get(task.id)}. ${displayTitle(task.title)}${owner ? " · " + displayTitle(owner) : ""}`);
    }
    for (const routine of dayRoutines.slice(0, 4)) lines.push("• " + displayTitle(routine));
    if (dayCalEntries.length) {
      for (const entry of dayCalEntries.slice(0, 4)) lines.push("• " + formatCalendarEntry(entry));
    } else if (hasCal) {
      lines.push("• Termin im Familienkalender");
    }
  }

  if (tasks && tasks.more) lines.push("", "Es gibt noch weitere Aufgaben in diesem Zeitraum.");
  if (!activeDays && tasks && busyDates !== null) {
    lines.push("", busyDates === undefined
      ? "Keine offenen Aufgaben oder Routinen in diesem Zeitraum. Den Kalender habe ich nicht geprüft."
      : "In diesem Zeitraum ist noch alles frei.");
  }
  if (extras?.plans?.length) {
    lines.push("", "Eure gemerkten Pläne", ...extras.plans.slice(0, 3).map(p => "• " + formatPlan(p)));
  }
  return { text: lines.join("\n"), refs: tasks ? { ...tasks, filter } : undefined };
}
