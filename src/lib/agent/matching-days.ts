import { z } from "zod";

export const calendarTopic = z.strictObject({
  from: z.iso.date(), through: z.iso.date(), term: z.string().trim().min(4).max(100),
});
export const matchingDescription = "Calendar dates matching a literal title fragment copied from current or the same verified term for a follow-up. Maximum 56 days inclusive. For an unspecified past event search backwards from today. State the bounds. With a likely typo, choose the longest distinctive intact part (at least four characters) copied verbatim from current. Describe partial matches as candidates, never as confirmed titles. A rejected filter is not a failed calendar connection. Retry with a valid period or a literal fragment. Combine with searchDocuments if requested. Clarify which day if multiple days match.";

export class InvalidCalendarFilter extends Error {
  constructor(readonly field: "term" | "period") {
    super(field === "term" ? "Missing calendar topic" : "Invalid calendar range");
  }
}

export function checkPeriod(from: string, through: string) {
  const span = Date.parse(through) - Date.parse(from);
  if (!Number.isFinite(span) || span < 0 || span > 55 * 86400000) throw new InvalidCalendarFilter("period");
}

// An empty list of occupied dates does not tell the model which weekday a
// date falls on. Pair each remaining date with its weekday before filtering.
export function freeCalendarDays(from: string, through: string, occupied: string[]) {
  checkPeriod(from, through);
  const taken = new Set(occupied);
  const weekday = new Intl.DateTimeFormat("en", { weekday: "long", timeZone: "UTC" });
  const days: { date: string; weekday: string }[] = [];
  const end = Date.parse(through);
  for (let time = Date.parse(from); time <= end; time += 86400000) {
    const date = new Date(time).toISOString().slice(0, 10);
    if (!taken.has(date)) days.push({ date, weekday: weekday.format(time) });
  }
  return days;
}
