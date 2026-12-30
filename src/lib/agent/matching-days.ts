import { z } from "zod";

export const calendarTopic = z.strictObject({
  from: z.iso.date(), through: z.iso.date(), term: z.string().trim().min(4).max(100),
});
export const matchingDescription = "Calendar dates matching a literal title fragment copied from current or the same verified term for a follow-up. Maximum 56 days inclusive. For an unspecified past event search backwards from today. State the bounds. A rejected filter is not a failed calendar connection. Retry with a valid period or ask the user to confirm the spelling if the intended term differs from their text. Combine with searchDocuments if requested. Clarify which day if multiple days match.";

export class InvalidCalendarFilter extends Error {
  constructor(readonly field: "term" | "period") {
    super(field === "term" ? "Missing calendar topic" : "Invalid calendar range");
  }
}

export function checkPeriod(from: string, through: string) {
  const span = Date.parse(through) - Date.parse(from);
  if (!Number.isFinite(span) || span < 0 || span > 55 * 86400000) throw new InvalidCalendarFilter("period");
}
