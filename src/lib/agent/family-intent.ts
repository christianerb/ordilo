import { filtersFor, selectors, type Selectors } from "./family-selectors";
import type { Focus } from "./family-focus";
import { omittedHop } from "./family-path";
import { mentionsName } from "./family-names";
import { z } from "zod";
import { key } from "./family-graph";
import type { MemoryCommand } from "./memory";

// Semantic read plan only. No account IDs, model-provided answers, writes or web lookups.
export const roles = {
  daughter: "tochter", son: "sohn", children: "kinder", mother: "mutter", father: "vater",
  sister: "schwester", brother: "bruder", partner: "partner",
} as const;
export const familyIntent = z.strictObject({
  field: z.enum(["school", "routine", "relationship", "birthday", "age", "names", "about"]),
  selectors: selectors.optional(),
  person: z.string().trim().min(1).max(100).nullable().describe("Exact person name from the current message, or null"),
  relative: z.enum(["daughter","son","children","mother","father","sister","brother","partner"]).nullable()
    .describe("Relationship to the current speaker, or null. Use exactly one of person and relative."),
});
export type FamilyIntent = z.infer<typeof familyIntent>;

export { mentionsName, namesOtherPerson } from "./family-names";

export function resolveFamilyIntent(intent: FamilyIntent, current: string): MemoryCommand | undefined {
  const { field, person, relative } = intent;
  if (relative && omittedHop(current,1)) return;
  if (!!person === !!relative) return;
  if (person) {
    if (!mentionsName(current,person)) return;
    if (field === "birthday" || field === "age") return { kind: "profiles", query: { type: field, name: key(person) } };
    if (field === "about") return { kind: "family", field, person };
    if (field === "relationship") return { kind: "family", field: "role", person };
  }
  const relation = relative ? roles[relative] : undefined;
  // A role specified without a name asks for the people occupying that
  // role. The inverse direction requires an explicit name above.
  if ((field === "names" || field === "relationship") && relation) return { kind: "family", field: "relative", person: "", relation };
  if (field === "school" || field === "routine") return { kind: "family", field, person: person ?? "", relation, ...filtersFor(field,intent.selectors) };
}

export type FollowField = Exclude<FamilyIntent["field"], "names" | "about">;

export function resolveFollowUp(field: FollowField, person: string, selected?: Selectors, focus?: Focus): MemoryCommand {
  if (field === "birthday" || field === "age") return { kind: "profiles", query: { type: field, name: person } };
  if (field === "relationship") return { kind: "family", field: "role", person };
  return { kind: "family", field, person, ...filtersFor(field, selected, focus) };
}
