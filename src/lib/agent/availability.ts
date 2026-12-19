import "server-only";
import { z } from "zod";
import { eventOccursOn } from "@/lib/calendar";
import type { createClient } from "@/lib/supabase/admin";

const maxEvents = 500;
const activeFrom = (day: string) => "recurrence.neq.none,ends_on.gte." + z.iso.date().parse(day);
const event = z.object({
  starts_on: z.iso.date(), ends_on: z.iso.date(),
  recurrence: z.enum(["none", "weekly", "biweekly", "monthly", "yearly"]),
  recurrence_until: z.iso.date().nullable(), recurrence_exceptions: z.array(z.iso.date()),
});

export function occupied(rows: unknown, from: string, through: string) {
  const events = z.array(event).max(maxEvents).parse(rows);
  const start = Date.parse(z.iso.date().parse(from));
  const end = Date.parse(z.iso.date().parse(through));
  if (end < start || end - start > 55 * 86400000) throw Error("Invalid calendar range");
  const dates: string[] = [];
  for (let time = start; time <= end; time += 86400000) {
    const day = new Date(time).toISOString().slice(0, 10);
    if (events.some(e => eventOccursOn(e, day))) dates.push(day);
  }
  return dates;
}

export async function busyDays(client: ReturnType<typeof createClient>, family: string, from: string, through: string) {
  const { data, error } = await client.from("calendar_events")
    .select("starts_on,ends_on,recurrence,recurrence_until,recurrence_exceptions")
    .eq("family_id", family).lte("starts_on", through).or(activeFrom(from))
    .limit(maxEvents + 1);
  if (error || !data) throw Error("Calendar unavailable");
  return occupied(data, from, through);
}

const timedEvent = event.extend({
  id: z.uuid(), all_day: z.boolean(), starts_time: z.iso.time().nullable(), ends_time: z.iso.time().nullable(),
});
type Slot = { day: string; start: string; end: string; id?: string };

export function overlapNotice(rows: unknown, slot: Slot) {
  let sameDay = false;
  for (const row of z.array(timedEvent).max(maxEvents).parse(rows)) {
    if (row.id === slot.id || !eventOccursOn(row, slot.day)) continue;
    if (row.all_day || row.starts_on !== row.ends_on || !row.starts_time || !row.ends_time) {
      sameDay = true;
    } else if (row.starts_time < slot.end + ":00" && row.ends_time > slot.start + ":00") {
      return "In dieser Zeit steht schon ein Termin im Familienkalender. ";
    }
  }
  return sameDay ? "An dem Tag gibt es auch einen ganztägigen oder mehrtägigen Eintrag. " : "";
}

export async function checkSlot(client: ReturnType<typeof createClient>, family: string, slot: Slot) {
  try {
    const { data,error } = await client.from("calendar_events")
      .select("id,starts_on,ends_on,recurrence,recurrence_until,recurrence_exceptions,all_day,starts_time,ends_time")
      .eq("family_id",family).lte("starts_on",slot.day).or(activeFrom(slot.day))
      .limit(maxEvents + 1).abortSignal(AbortSignal.timeout(2500));
    if (!error) return overlapNotice(data,slot);
  } catch {
    // Incomplete data must not be interpreted as a free slot.
  }
  return "Ich konnte Überschneidungen gerade nicht prüfen. ";
}

export function calendarEventsForDay(rows: unknown, day: string) {
  z.iso.date().parse(day);
  const items = timedEvent.array().max(maxEvents).parse(rows).filter(row => eventOccursOn(row, day));
  return {
    dates: items.length ? [day] : [],
    events: items.flatMap(row => {
      if (row.all_day || row.starts_on !== row.ends_on || !row.starts_time || !row.ends_time) return [];
      return [{ kind: "calendar" as const, day, start: row.starts_time.slice(0,5), end: row.ends_time.slice(0,5) }];
    }),
  };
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
    .select("id,starts_on,ends_on,recurrence,recurrence_until,recurrence_exceptions,all_day,starts_time,ends_time")
    .eq("family_id",family).lte("starts_on",day).or(activeFrom(day))
    .limit(maxEvents + 1).abortSignal(AbortSignal.timeout(2500));
  if (error || !data) throw Error("Calendar unavailable");
  return calendarEventsForDay(data, day);
}

export async function dayCalendarSlots(client: ReturnType<typeof createClient>, family: string, day: string) {
  const { data, error } = await client.from("calendar_events")
    .select("id,starts_on,ends_on,recurrence,recurrence_until,recurrence_exceptions,all_day,starts_time,ends_time")
    .eq("family_id", family).lte("starts_on", day).or(activeFrom(day))
    .limit(maxEvents + 1).abortSignal(AbortSignal.timeout(2500));
  if (error || !data) throw Error("Calendar unavailable");
  return calendarSlotsForDay(data, day);
}
