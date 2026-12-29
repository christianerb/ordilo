import { familyFilters } from "./family-context";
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
  field: z.enum(["school", "routine", "relationship", "birthday", "age", "names"]),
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
    if (field === "relationship") return { kind: "family", field: "role", person };
  }
  const relation = relative ? roles[relative] : undefined;
  if (field === "names" && relation) return { kind: "family", field: "relative", person: "", relation };
  if (field === "school" || field === "routine") return { kind: "family", field, person: person ?? "", relation, ...familyFilters(field,current) };
}

export function resolveFollowUp(field: "birthday"|"age"|"relationship"|"school"|"routine", person: string, institution?: "schule" | "kita", current = ""): MemoryCommand {
  return field === "birthday" || field === "age" ? { kind: "profiles", query: { type: field, name: person } }
    : { kind: "family", field: field === "relationship" ? "role" : field, person, ...(field === "relationship" ? {} : familyFilters(field,current)), ...(field === "school" && institution ? {institution} : {}) };
}
