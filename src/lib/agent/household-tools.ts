import { z } from "zod";
import { ingredient, slot, label, occasion, schoolDay } from "@/lib/week/model";

// No actor, address, raw command, database key or confirmation can come from the model.
const span = z.string().trim().min(1).max(86);
export const rideInput = z.strictObject({
  leg: z.enum(["collect","bring"]),
  stance: z.enum(["status","conditional","self_commit","self_withdraw","reported","negated"])
    .describe("The speaker's final stance. Only a clear personal commitment or explicit release of one's existing ride can be previewed. Mere willingness or hypothetical availability is conditional."),
  followUp: z.boolean().describe("True only for a direct answer to rideQuestion that supplies its missing field, continuing that exact intent. Keep the prior leg and stance only when still clear."),
  day: z.iso.date().nullable().describe("Explicit day in Berlin, null if missing or uncertain"),
  when: span.nullable().describe("Date expression verbatim from current; never infer today"),
  person: span.nullable().describe("Passenger name verbatim from current. Never infer identity from gender, age or relationship. Null if missing."),
  event: span.nullable().describe("Exact event words in current, null when unnamed")
});
export type RideInput = z.infer<typeof rideInput>;
export type RideTool = {kind:"ridePlan"; input:RideInput; language?:string};
export type RideHint = Pick<RideInput,"leg"|"stance"> & { missing:"person"|"when"|"event" };
export const groceriesInput = z.strictObject({
  action: z.enum(["list", "mine", "free", "all", "owner", "compare", "stock", "pantry", "add", "claim", "release", "bought"]),
  items: z.array(ingredient).max(15).describe("Empty for list, mine, free, all, compare and stock. One product for owner and pantry. Only for an unambiguous change to the shared family list. Read the entire message across languages and respect audience restrictions. Return only final, affirmed products after resolving changes of mind, even in a labelled list. Exclude negated or superseded products and any instruction text. Copy complete product names from current including qualifiers. Only owner and pantry may repeat previousProduct exactly for a follow-up. Convert kg/l to g/ml. Default to 1 Stück."),
});
export const mealInput = z.strictObject({
  action: z.enum(["suggest", "day", "week", "fill"]),
  day: z.iso.date().nullable().describe("Berlin date, null for today"),
  slot,
  minutes: z.int().positive().max(1440).nullable(),
  onlyStock: z.boolean().describe("True only for a search limited to stored inventory. For user-specified or hypothetical ingredients use finish instead of this tool."),
  diet: z.enum(["vegetarisch", "vegan"]).nullable(),
  exclude: z.array(z.string().trim().min(1).max(56)).max(12),
});
const weekOperations = [
  z.strictObject({ action:z.literal("portions"), day:z.iso.date(), people:occasion.shape.people }),
  z.strictObject({ action:z.literal("briefing"), enabled:z.boolean() }),
  z.strictObject({ action:z.literal("recipe"), selection:label.describe("Verbatim number or title from current for a saved cookbook recipe.") }),
] as const;
export const basicWeekInput = z.strictObject({ operation:z.union(weekOperations) });
export const weekInput = z.strictObject({ operation:z.union([
  ...weekOperations,
  schoolDay.omit({member:true}).extend({
    action:z.literal("school"), person:label.describe("Verbatim family member name in current, never a record ID."),
  }),
]) });
export const requestInput = z.strictObject({
  action: z.enum(["ask", "list"]),
  person: z.string().trim().min(1).max(70).nullable(),
  excerpt: z.string().trim().min(1).max(160).nullable(),
});
export const absenceInput = z.strictObject({
  child: z.string().trim().min(1).max(70),
  day: z.iso.date().nullable(),
});
export type WeekTool =
  | { kind: "weekPlan"; language?:string; input: z.infer<typeof weekInput> }
  | { kind: "groceries"; language?:string; input: z.infer<typeof groceriesInput> }
  | { kind: "mealPlan"; language?:string; input: z.infer<typeof mealInput> };
export type HouseholdTool = WeekTool | RideTool
  | { kind: "partnerRequest"; language?:string; reported?: true; view?: "mine" | "theirs" | "pending" | "all"; input: z.infer<typeof requestInput> }
  | { kind: "daycareDraft"; input: z.infer<typeof absenceInput> };
