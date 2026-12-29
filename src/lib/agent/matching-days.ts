import { z } from "zod";

export const calendarTopic = z.strictObject({
  from: z.iso.date(), through: z.iso.date(), term: z.string().trim().min(4).max(100),
});
export const matchingDescription = "Calendar dates matching a literal title fragment copied from current or the same verified term for a follow-up. Maximum 56 days inclusive. Without a specified date check a nearby period and state its bounds. Combine with searchDocuments if requested. Clarify which day if multiple days match.";
