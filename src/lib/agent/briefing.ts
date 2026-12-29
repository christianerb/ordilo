import { briefingLabels, fillCopy } from "./card-copy";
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
type Copy = { locale:string; labels:typeof briefingLabels };
export type BriefingExtras = {
  copy?: Copy;
  calendarReminders?: (titles: string[]) => string[];
  coordinate?: boolean;
  birthdays?: BriefingBirthday[];
  plans?: BriefingPlan[];
  resolveTaskAssignees?: (taskIds: readonly string[]) => Promise<ReadonlyMap<string, string>>;
};

// Keep the read bounded to the same three nearby days or seven-day
// windows regardless of the model's phrasing, locale or time zone.
export function briefingDay(period: "today" | "tomorrow" | "dayAfterTomorrow", received: string) {
  let time = Date.parse(received);
  if (period !== "today") time = nextBerlinMidnight(time);
  if (period === "dayAfterTomorrow") time = nextBerlinMidnight(time);
  return berlinDay(new Date(time));
}

export function briefingWeek(nextWeek: boolean, received: string) {
  const today = berlinDay(new Date(received));
  const todayMs = Date.parse(today + "T00:00:00Z");
  if (!Number.isFinite(todayMs)) return;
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

function formatBirthday(b: BriefingBirthday, labels: typeof briefingLabels) {
  const name = displayTitle(b.name);
  return b.age !== undefined ? fillCopy(labels.age, { name, age:String(b.age) }) : fillCopy(labels.birthday, { name });
}

function formatDate(day: string, locale: string, withDay = false) {
  return new Intl.DateTimeFormat(locale, {
    weekday: withDay ? "short" : undefined, month:"short", day:"numeric", timeZone:"UTC", calendar:"gregory",
  }).format(new Date(day));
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

function formatCalendarEntry(entry: CalendarDayEntry, labels: typeof briefingLabels, locale:string) {
  const title = displayTitle(entry.title);
  if (entry.allDay || !entry.start || !entry.end) return labels.allDay + " · " + title;
  return entry.start + "–" + entry.end + (locale === "de" ? " Uhr" : "") + " · " + title;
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
  const { labels, locale } = extras?.copy ?? { locale:"de", labels:briefingLabels };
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
  const lines = [locale !== "de"
    ? fillCopy(planning ? labels.plan : labels.day, {date:formatDate(day, locale)})
    : style.warm && !style.compact ?
    "Am "+displayDate(day)+(planning?" würde ich so anfangen.":" steht bei euch Folgendes an.") :
    title + displayDate(day)];
  if (extras?.calendarReminders) {
    const reminders = extras.calendarReminders((calendarEntries ?? []).map(item => item.title));
    if (reminders.length) lines.push("", labels.reminders, ...reminders.map(value => "• " + value));
  }
  if (extras?.birthdays?.length) {
    lines.push("", labels.birthdays, ...extras.birthdays.slice(0, 6).map(b => "• " + formatBirthday(b, labels)));
  }
  const taskAssignees = tasks?.visible.length && extras?.resolveTaskAssignees
    ? await extras.resolveTaskAssignees(tasks.visible.map(t => t.id)).catch(() => new Map<string, string>())
    : undefined;
  if (!tasks) lines.push(labels.taskError);
  else if (!tasks.visible.length) lines.push(labels.noTasks);
  else {
    lines.push("", labels.tasks, ...tasks.visible.map((task, i) => {
      const owner = taskAssignees?.get(task.id);
      return (i + 1) + ". " + displayTitle(task.title) + (owner ? " · " + displayTitle(owner) : "");
    }));
    if (tasks.more) lines.push(labels.moreTasks);
    if (extras?.coordinate && taskAssignees) {
      const pickup = handoff(tasks.visible, taskAssignees);
      if (pickup) lines.push(pickup);
    }
  }
  if (routines.length) lines.push("", labels.routines, ...routines.slice(0,6).map(note => "• " + displayTitle(note)));
  if (routines.length > 6) lines.push(labels.moreRoutines);
  if (dates === undefined) {
    lines.push("", labels.missing);
  } else if (dates === null) {
    lines.push("", labels.calendarError);
  } else if (calendarEntries?.length) {
    lines.push("", labels.calendar, ...calendarEntries.slice(0, 6).map(entry => "• " + formatCalendarEntry(entry, labels, locale)));
    if (calendarEntries.length > 6) lines.push(labels.moreEvents);
  } else {
    lines.push("", dates.includes(day) ? labels.busy : labels.clear);
  }
  if (extras?.plans?.length) {
    lines.push("", labels.plans, ...extras.plans.slice(0, 3).map(p => "• " + formatPlan(p)));
  }
  const slots = calendarResult && !Array.isArray(calendarResult) ? calendarResult.events : [];
  const events = familyEvents(day, tasks?.visible.map(task => task.title) ?? [], routines, slots);
  // Only surface actionable collisions. Keep the requested full day in the list.
  const today = berlinDay(now);
  const clock = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  const conflicts = conflictingTimes(events).filter(at => day > today || (day === today && at >= clock));
  if (conflicts.length && locale !== "de") {
    lines.splice(1, 0, fillCopy(labels.overlap, { time: conflicts.join(", ") }));
  } else if (conflicts.length) {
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
      if (locale !== "de") lines.push(first < 0 ? labels.ordered : fillCopy(labels.noTime, { index:String(first+1) }));
      else if (first >= 0) lines.push("Bei Aufgabe " + (first+1) + " erkenne ich keine eindeutige Uhrzeit. Sag mir zum Verschieben bitte die Nummer und den neuen Tag.");
      else lines.push("Die Aufgaben sind nach Uhrzeit sortiert. Soll ich eine davon verschieben?");
    }
    lines.push(labels.unchanged);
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
    copy?: Copy;
    birthdaysByDay?: Record<string, BriefingBirthday[]>;
    plans?: BriefingPlan[];
    resolveTaskAssignees?: (taskIds: readonly string[]) => Promise<ReadonlyMap<string, string>>;
  },
  preferences: Preferences = {},
) {
  const { labels, locale } = extras?.copy ?? { locale:"de", labels:briefingLabels };
  const filter = { from: startDay, through: endDay, match: null };
  const [tasks, busyDates] = await Promise.all([
    taskTools(reads, true).search(filter).catch(() => null),
    calendarBusy?.().catch(() => null),
  ]);
  const style = replyStyle(preferences);
  const date = (day: string) => locale === "de" ? shortDate(day) : formatDate(day, locale);
  const rangeLabel = `${date(startDay)} – ${date(endDay)}`;
  const header = locale !== "de" ? fillCopy(labels.week, {range:rangeLabel}) : style.direct || style.compact
    ? `Wochenüberblick (${rangeLabel})`
    : `Dein Wochenüberblick (${rangeLabel})`;
  const lines = [header];
  if (!tasks) lines.push(labels.taskError);
  if (busyDates === null) lines.push(labels.calendarError);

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
    const label = locale !== "de" ? formatDate(day,locale,true) : `${shortWeekdays[new Date(ms).getUTCDay()]}, ${shortDate(day)}`;
    lines.push("", label);
    for (const birthday of dayBirthdays.slice(0, 4)) lines.push((locale === "de" ? "• Geburtstag: " : "• ") + formatBirthday(birthday, labels));
    for (const task of dayTasks) {
      const owner = taskAssignees?.get(task.id);
      lines.push(`${taskIndex.get(task.id)}. ${displayTitle(task.title)}${owner ? " · " + displayTitle(owner) : ""}`);
    }
    for (const routine of dayRoutines.slice(0, 4)) lines.push("• " + displayTitle(routine));
    if (dayCalEntries.length) {
      for (const entry of dayCalEntries.slice(0, 4)) lines.push("• " + formatCalendarEntry(entry, labels, locale));
    } else if (hasCal) {
      lines.push("• " + labels.event);
    }
  }

  if (tasks && tasks.more) lines.push("", locale === "de" ? "Es gibt noch weitere Aufgaben in diesem Zeitraum." : labels.moreTasks);
  if (!activeDays && tasks && busyDates !== null) {
    lines.push("", busyDates === undefined
      ? labels.emptyTasks + " " + labels.missing
      : labels.empty);
  }
  if (extras?.plans?.length) {
    lines.push("", labels.plans, ...extras.plans.slice(0, 3).map(p => "• " + formatPlan(p)));
  }
  return { text: lines.join("\n"), refs: tasks ? { ...tasks, filter } : undefined };
}
