import "server-only";
import { z } from "zod";
import { appointment } from "./appointment-labels";
import { fillCopy } from "./card-copy";
import { eventOccursOn } from "@/lib/calendar";
import { checkPeriod, InvalidCalendarFilter } from "./matching-days";
import type { createClient } from "@/lib/supabase/admin";

const maxEvents = 500;
const activeFrom = (day: string) => "recurrence.neq.none,ends_on.gte." + z.iso.date().parse(day);
const event = z.object({
  starts_on: z.iso.date(), ends_on: z.iso.date(),
  recurrence: z.enum(["none", "weekly", "biweekly", "monthly", "yearly"]),
  recurrence_until: z.iso.date().nullable(), recurrence_exceptions: z.array(z.iso.date()),
});

export type CalendarDayEntry = {
  title: string;
  start?: string;
  end?: string;
  allDay: boolean;
};

function cleanEventTitle(title?: string | null) {
  if (!title) return;
  const cleaned = title.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim().slice(0, 120);
  return cleaned || undefined;
}

export function occupied(rows: unknown, from: string, through: string) {
  const events = z.array(event).max(maxEvents).parse(rows);
  const start = Date.parse(z.iso.date().parse(from));
  const end = Date.parse(z.iso.date().parse(through));
  checkPeriod(from, through);
  const dates: string[] = [];
  for (let time = start; time <= end; time += 86400000) {
    const day = new Date(time).toISOString().slice(0, 10);
    if (events.some(e => eventOccursOn(e, day))) dates.push(day);
  }
  return dates;
}

async function calendarDays(client: ReturnType<typeof createClient>, family: string, from: string, through: string, title = "") {
  checkPeriod(from, through);
  const { data, error } = await client.from("calendar_events")
    .select(title + "starts_on,ends_on,recurrence,recurrence_until,recurrence_exceptions")
    .eq("family_id", family).lte("starts_on", z.iso.date().parse(through)).or(activeFrom(from))
    .limit(maxEvents + 1);
  if (error || !data) throw Error("Calendar unavailable");
  return data as unknown;
}

export async function busyDays(client: ReturnType<typeof createClient>, family: string, from: string, through: string) {
  return occupied(await calendarDays(client, family, from, through), from, through);
}

// Do not expose calendar titles to the model. Only filter by a literal
// substring supplied now or the exact filter previously checked for this user.
export async function matchingDays(client: ReturnType<typeof createClient>, family: string, current: string,
  term: string, from: string, through: string, previousTerm?: string) {
  const normalize = (text: string) => text.normalize("NFC").toLocaleLowerCase("de");
  const needle = normalize(term.trim());
  if (needle.length < 4 || (!normalize(current).includes(needle) && normalize(previousTerm ?? "") !== needle))
    throw new InvalidCalendarFilter("term");
  const rows = z.array(event.extend({ title: z.string().nullable() })).max(maxEvents)
    .parse(await calendarDays(client, family, from, through, "title,"));
  return occupied(rows.filter(row => row.title && normalize(row.title).includes(needle)), from, through);
}

const timedEvent = event.extend({
  id: z.uuid(),
  title: z.string().max(200).nullish(),
  all_day: z.boolean(),
  starts_time: z.iso.time().nullable(),
  ends_time: z.iso.time().nullable(),
});
type Slot = { day: string; start: string; end: string; id?: string };

export function overlapNotice(rows: unknown, slot: Slot, labels = appointment) {
  let sameDay = false;
  let sameDayTitle: string | undefined;
  for (const row of z.array(timedEvent).max(maxEvents).parse(rows)) {
    if (row.id === slot.id || !eventOccursOn(row, slot.day)) continue;
    const title = cleanEventTitle(row.title);
    if (row.all_day || row.starts_on !== row.ends_on || !row.starts_time || !row.ends_time) {
      sameDay = true;
      if (!sameDayTitle && title) sameDayTitle = title;
    } else if (row.starts_time < slot.end + ":00" && row.ends_time > slot.start + ":00") {
      if (title) {
        const range = fillCopy(labels.range, { start: row.starts_time.slice(0, 5), end: row.ends_time.slice(0, 5) });
        return fillCopy(labels.overlapNamed, { title, range }) + " ";
      }
      return labels.overlap + " ";
    }
  }
  if (!sameDay) return "";
  return (sameDayTitle ? fillCopy(labels.busyNamed, { title: sameDayTitle }) : labels.busy) + " ";
}

export async function checkSlot(client: ReturnType<typeof createClient>, family: string, slot: Slot, labels = appointment) {
  try {
    const { data,error } = await client.from("calendar_events")
      .select("id,title,starts_on,ends_on,recurrence,recurrence_until,recurrence_exceptions,all_day,starts_time,ends_time")
      .eq("family_id",family).lte("starts_on",slot.day).or(activeFrom(slot.day))
      .limit(maxEvents + 1).abortSignal(AbortSignal.timeout(2500));
    if (!error) return overlapNotice(data, slot, labels);
  } catch {
    // Incomplete data must not be interpreted as a free slot.
  }
  return labels.unavailable + " ";
}

function toDayEntries(items: z.infer<typeof timedEvent>[]): CalendarDayEntry[] {
  const entries: CalendarDayEntry[] = [];
  for (const row of items) {
    const title = cleanEventTitle(row.title) ?? "Termin";
    if (row.all_day || row.starts_on !== row.ends_on || !row.starts_time || !row.ends_time) {
      entries.push({ title, allDay: true });
    } else {
      entries.push({
        title,
        start: row.starts_time.slice(0, 5),
        end: row.ends_time.slice(0, 5),
        allDay: false,
      });
    }
  }
  return entries.sort((a, b) => {
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
    return (a.start ?? "").localeCompare(b.start ?? "") || a.title.localeCompare(b.title, "de");
  });
}

export function calendarEventsForDay(rows: unknown, day: string) {
  z.iso.date().parse(day);
  const items = timedEvent.array().max(maxEvents).parse(rows).filter(row => eventOccursOn(row, day));
  return {
    dates: items.length ? [day] : [],
    events: items.flatMap(row => {
      if (row.all_day || row.starts_on !== row.ends_on || !row.starts_time || !row.ends_time) return [];
      const title = cleanEventTitle(row.title);
      return [{
        kind: "calendar" as const,
        day,
        start: row.starts_time.slice(0, 5),
        end: row.ends_time.slice(0, 5),
        ...(title ? { title } : {}),
      }];
    }),
    entries: toDayEntries(items),
  };
}

export function calendarEntriesByDay(rows: unknown, from: string, through: string) {
  const items = timedEvent.array().max(maxEvents).parse(rows);
  const start = Date.parse(z.iso.date().parse(from));
  const end = Date.parse(z.iso.date().parse(through));
  if (end < start || end - start > 55 * 86400000) throw Error("Invalid calendar range");
  const result: Record<string, CalendarDayEntry[]> = {};
  for (let time = start; time <= end; time += 86400000) {
    const day = new Date(time).toISOString().slice(0, 10);
    const matching = items.filter(row => eventOccursOn(row, day));
    if (matching.length) result[day] = toDayEntries(matching);
  }
  return result;
}

export function calendarSlotsForDay(rows: unknown, day: string) {
  z.iso.date().parse(day);
  const items = timedEvent.array().max(maxEvents).parse(rows).filter(row => eventOccursOn(row, day));
  let hasAllDay = false;
  const busyIntervals: { start: string; end: string }[] = [];
  for (const row of items) {
    if (row.all_day || row.starts_on !== row.ends_on || !row.starts_time || !row.ends_time) {
      hasAllDay = true;
    } else {
      busyIntervals.push({ start: row.starts_time.slice(0, 5), end: row.ends_time.slice(0, 5) });
    }
  }
  busyIntervals.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  return { hasAllDay, busyIntervals };
}

export async function briefingCalendar(client: ReturnType<typeof createClient>, family: string, day: string) {
  const { data,error } = await client.from("calendar_events")
    .select("id,title,starts_on,ends_on,recurrence,recurrence_until,recurrence_exceptions,all_day,starts_time,ends_time")
    .eq("family_id",family).lte("starts_on",day).or(activeFrom(day))
    .limit(maxEvents + 1).abortSignal(AbortSignal.timeout(2500));
  if (error || !data) throw Error("Calendar unavailable");
  return calendarEventsForDay(data, day);
}

export async function weeklyCalendarEntries(client: ReturnType<typeof createClient>, family: string, from: string, through: string) {
  const { data, error } = await client.from("calendar_events")
    .select("id,title,starts_on,ends_on,recurrence,recurrence_until,recurrence_exceptions,all_day,starts_time,ends_time")
    .eq("family_id", family).lte("starts_on", through).or(activeFrom(from))
    .limit(maxEvents + 1).abortSignal(AbortSignal.timeout(2500));
  if (error || !data) throw Error("Calendar unavailable");
  return calendarEntriesByDay(data, from, through);
}

export async function dayCalendarSlots(client: ReturnType<typeof createClient>, family: string, day: string, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(2500);
  const { data, error } = await client.from("calendar_events")
    .select("id,starts_on,ends_on,recurrence,recurrence_until,recurrence_exceptions,all_day,starts_time,ends_time")
    .eq("family_id", family).lte("starts_on", day).or(activeFrom(day))
    .limit(maxEvents + 1).abortSignal(signal ? AbortSignal.any([signal, timeout]) : timeout);
  if (error || !data) throw Error("Calendar unavailable");
  return calendarSlotsForDay(data, day);
}
