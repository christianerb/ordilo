import { z } from "zod";
import { clockTime } from "@/lib/schemas/clock";
import { revisionPatch } from "./contracts";
import { retimeTitle, singleClockTime } from "./task-clock";

// This handoff cannot carry a title, proposal identifier or an assignee.
export const draftTiming = z.strictObject({
  day: z.iso.date().nullable(),
  time: clockTime.nullable(),
  halfDayMissing: z.boolean(),
  resumes: z.boolean(),
});
export type DraftTiming = z.infer<typeof draftTiming>;

export function timingPatch(title: string, change: DraftTiming, language: string) {
  let time = change.time;
  if (change.halfDayMissing) {
    // Colloquial twelve-hour times need a unique nearby anchor in this
    // specific title. Never guess based on another task or the time now.
    const prior = singleClockTime(title);
    if (!time || !prior || Number(time.slice(0, 2)) >= 12) return;
    const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
    const later = String(Number(time.slice(0, 2)) + 12) + time.slice(2);
    time = [time, later].find(t => Math.abs(minutes(t) - minutes(prior)) <= 120) ?? null;
    if (!time) return;
  }
  const value = time && (language.split("-")[0].toLowerCase() === "de"
    ? String(Number(time.slice(0, 2))) + (time.endsWith(":00") ? "" : time.slice(2)) + " Uhr" : time);
  const updated = value && retimeTitle(title, value);
  if (time && !updated) return;
  const patch = revisionPatch.safeParse({
    ...(updated && { title: updated }), ...(change.day && { due_date: change.day }),
  });
  return patch.success ? patch.data : undefined;
}
