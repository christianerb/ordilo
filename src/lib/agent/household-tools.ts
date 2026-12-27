import { z } from "zod";
import { ingredient, slot } from "@/lib/week/model";

// No actor, address, raw command, database key or confirmation can come from the model.
export const groceriesInput = z.strictObject({
  action: z.enum(["list", "mine", "free", "all", "owner", "compare", "stock", "pantry", "add", "claim", "release", "bought"]),
  items: z.array(ingredient).max(15).describe("Empty for list, mine, free, all, compare and stock. One product for owner and pantry. Copy complete product names from current including qualifiers. Convert kg/l to g/ml. Default to 1 Stück."),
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
  | { kind: "groceries"; language?:string; input: z.infer<typeof groceriesInput> }
  | { kind: "mealPlan"; language?:string; input: z.infer<typeof mealInput> };
export type HouseholdTool = WeekTool
  | { kind: "partnerRequest"; language?:string; input: z.infer<typeof requestInput> }
  | { kind: "daycareDraft"; input: z.infer<typeof absenceInput> };
