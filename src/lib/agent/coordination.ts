import type { CalendarDayEntry } from "./availability";
import { singleClockTime } from "./task-clock";
import { displayTitle, taskTools, type TaskReads } from "./tasks";

// Describe only simultaneous entries, without interpreting a title or assuming attendance.
export function collision(at: string, titles: string[], entries: CalendarDayEntry[]) {
  const active = entries.filter(e => !e.allDay && e.start && e.end && e.start <= at && at < e.end);
  const names = [...titles.filter(title => singleClockTime(title) === at), ...active.map(e => e.title)]
    .map(displayTitle).filter(name => name && name !== "Termin");
  const distinct = [...new Set(names)];
  return distinct.length >= 2 ? "„" + distinct.slice(0, 2).join("“ und „") + "“" : "";
}

// A single follow-up the morning after the due date. Never alter the numbered task list.
export async function followUp(yesterday: string, reads: TaskReads) {
  const page = await taskTools(reads, true).search({ from: yesterday, through: yesterday, match: null }).catch(() => null);
  const task = page?.visible.find(item => item.due_date === yesterday);
  if (!task) return "";
  return "Von gestern ist „" + displayTitle(task.title) + "“ noch offen. Soll ich beim Planen helfen?";
}
