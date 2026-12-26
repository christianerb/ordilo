import "server-only";
import { z } from "zod";
import { eventOccursOn } from "@/lib/calendar";
import { type Db } from "./store";
import { type Member, type PlanEvent, WeekError, weekDays } from "./model";

export type Schedule = { members: Member[]; events: PlanEvent[] };
const repeat = z.enum(["none", "weekly", "biweekly", "monthly", "yearly"]);
export async function schedule(db: Db, family: string, start: string, profiles: boolean): Promise<Schedule> {
  const days = weekDays(z.iso.date().parse(start));
  const { data, error } = await db
    .from("calendar_events")
    .select(
      "id,title,starts_on,ends_on,starts_time,ends_time,all_day,recurrence,recurrence_until,recurrence_exceptions,location,responsible_member_id,document_id",
    )
    .eq("family_id", family)
    .lte("starts_on", days[6])
    .or("recurrence.neq.none,ends_on.gte." + days[0])
    .limit(501);
  if (error || !data || data.length > 500)
    throw new WeekError("Euer Kalender ist gerade nicht vollständig abrufbar.");
  const events: PlanEvent[] = [];
  const members: Member[] = [];
  if (profiles) members.push(...(await participants(db, family)));
  for (const row of data) {
    const occurrence = { ...row, recurrence: repeat.parse(row.recurrence) };
    for (const day of days) {
      if (!eventOccursOn(occurrence, day)) continue;
      const all = row.all_day || row.starts_on !== row.ends_on;
      events.push({
        day,
        id: row.id,
        title: row.title.replace(/\s+/gu, " ").slice(0, 160),
        attendees: [],
        owner: profiles ? row.responsible_member_id : null,
        location: row.location,
        document: row.document_id,
        start: all ? null : (row.starts_time?.slice(0, 5) ?? null),
        end: all ? null : (row.ends_time?.slice(0, 5) ?? null),
      });
    }
  }
  const ids = Array.from(new Set(events.map((e) => e.id)));
  if (profiles)
    for (let i = 0; i < ids.length; i += 75) {
      const result = await db
        .from("calendar_event_attendees")
        .select("event_id,family_member_id")
        .in("event_id", ids.slice(i, i + 75));
      if (result.error || result.data.length >= 1000)
        throw new WeekError("Die Teilnehmerliste ist unvollständig.");
      for (const row of result.data) {
        if (!members.some((m) => m.id === row.family_member_id)) continue;
        for (const e of events) if (e.id === row.event_id) e.attendees.push(row.family_member_id);
      }
    }
  return { members, events };
}

export async function participants(db: Db, family: string): Promise<Member[]> {
  const people = await db.from("family_members").select("id,name,linked_user_id").eq("family_id", family);
  if (people.error) throw new WeekError("Ich konnte die Familienmitglieder nicht laden.");
  return people.data.map((m) => ({ id: m.id, name: m.name, account: m.linked_user_id }));
}
