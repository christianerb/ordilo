import { singleClockTime } from "./task-clock";

// Per-turn projection only. No raw titles, actor identities or calendar details leave the readers.
export type FamilyEvent =
  | { kind: "task" | "routine"; day: string; at: string }
  | { kind: "calendar"; day: string; start: string; end: string; title?: string };

export function familyEvents(day: string, tasks: string[], routines: string[], calendar: FamilyEvent[]) {
  const events = calendar.filter(item => item.day === day && item.kind === "calendar");
  const result: FamilyEvent[] = [...events];
  for (const kind of ["task", "routine"] as const) {
    for (const title of kind === "task" ? tasks : routines) {
      const at = singleClockTime(title);
      if (at) result.push({ kind, day, at });
    }
  }
  return result;
}

export function conflictingTimes(events: FamilyEvent[]) {
  const conflicts = new Set<string>();
  for (const item of events) {
    if (item.kind === "calendar") {
      if (item.start < item.end && events.some(other => other !== item && other.kind === "calendar" &&
        other.day === item.day && other.start <= item.start && item.start < other.end &&
        (other.start !== item.start || other.end !== item.end || other.title !== item.title))) {
        conflicts.add(item.start);
      }
      continue;
    }
    if (events.some(other => other !== item && other.day === item.day &&
      (other.kind === "calendar" ? other.start <= item.at && item.at < other.end : item.at === other.at))) {
      conflicts.add(item.at);
    }
  }
  return [...conflicts].sort();
}
