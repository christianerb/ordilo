import { z } from "zod";
import { activityLabels } from "./family-activities";
import { routineDays, type Question } from "./family-context";
import type { Focus } from "./family-focus";

// Public vocabulary only. Never include a household's activities, names or
// stored notes in the interpretation schema.
export const selectors = z.strictObject({
  weekday: z.number().int().min(1).max(7).nullable().describe("ISO weekday of a recurring activity. Monday is 1."),
  activity: z.enum(Object.keys(activityLabels) as [keyof typeof activityLabels, ...(keyof typeof activityLabels)[]])
    .nullable().describe("Translate the activity to its category. Do not map an unlisted activity to a different one. Consult family notes instead."),
  institution: z.enum(["school", "daycare"]).nullable(),
}).nullable().describe("Only constraints explicit in this message. Null when there are none.");
export type Selectors = z.infer<typeof selectors>;

export function filtersFor(field: "school" | "routine", selected?: Selectors, focus?: Focus):
  Pick<Question, "activity" | "day" | "institution"> {
  if (field === "school") {
    const institution = selected?.institution;
    return { institution: institution ? (institution === "school" ? "schule" : "kita")
      : focus?.field === "school" ? focus.institution : undefined };
  }
  const last = focus?.field === "routine" ? focus : undefined;
  const activity = selected?.activity ? activityLabels[selected.activity].toLocaleLowerCase("de") : last?.activity;
  const day = selected?.weekday ? routineDays[selected.weekday - 1]
    : activity === last?.activity ? last?.day : undefined;
  return { activity, day };
}
