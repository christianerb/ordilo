import "server-only";
import { z } from "zod";
import { eventOccursOn } from "@/lib/calendar";
import type { createClient } from "@/lib/supabase/admin";

const event = z.object({
  starts_on: z.iso.date(), ends_on: z.iso.date(),
  recurrence: z.enum(["none", "weekly", "biweekly", "monthly", "yearly"]),
  recurrence_until: z.iso.date().nullable(), recurrence_exceptions: z.array(z.iso.date()),
});

export function occupied(rows: unknown, from: string, through: string) {
  const events = z.array(event).max(500).parse(rows);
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
    .eq("family_id", family).lte("starts_on", through).or("recurrence.neq.none,ends_on.gte." + z.iso.date().parse(from))
    .limit(501);
  if (error || !data) throw Error("Calendar unavailable");
  return occupied(data, from, through);
}
