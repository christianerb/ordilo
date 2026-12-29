import { z } from "zod";

const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const interval = z.object({ start: clock, end: clock }).refine(t => t.start < t.end);
const availability = z.object({
  day: z.iso.date(),
  busyIntervals: z.array(interval).max(100),
  hasAllDay: z.boolean(),
  routineTimes: z.array(clock).max(100),
  routinesUnavailable: z.boolean().optional(),
  taskTimes: z.array(clock).max(100),
  openTaskCount: z.number().int().min(0).max(100).nullable(),
  incomplete: z.boolean(),
});

function minutes(time: string) {
  const [hours, mins] = time.split(":").map(Number);
  return 60 * hours + mins;
}

// Work only with clock values. Keep simultaneous family entries distinct,
// but never infer who attends them, travel time or a free slot.
export function dayPressure(raw: unknown, day: string) {
  const slots = availability.parse(raw);
  if (slots.day !== day || slots.taskTimes.length > (slots.openTaskCount ?? 0)) throw Error("Inconsistent day");
  const intervals = slots.busyIntervals.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  const overlaps = new Set<string>();
  const transitions: { from: string; to: string; minutes: number }[] = [];
  let end: string | undefined;
  for (const slot of intervals) {
    if (end && slot.start < end) overlaps.add(slot.start);
    else if (end) transitions.push({ from: end, to: slot.start, minutes: minutes(slot.start) - minutes(end) });
    if (!end || slot.end > end) end = slot.end;
  }
  const during = (time: string) => intervals.some(slot => slot.start <= time && time < slot.end);
  const routines = slots.routinesUnavailable ? [] : slots.routineTimes;
  return { ...slots, routineTimes: routines, overlaps: [...overlaps],
    shortestTransition: transitions.sort((a, b) => a.minutes - b.minutes)[0] ?? null,
    taskHintsDuringEvents: slots.taskTimes.filter(during), routinesDuringEvents: routines.filter(during) };
}
