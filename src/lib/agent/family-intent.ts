import { z } from "zod";
import { key } from "./family-graph";
import type { MemoryCommand } from "./memory";

// Semantic read plan only. No account IDs, model-provided answers, writes or web lookups.
export const roles = {
  daughter: "tochter", son: "sohn", children: "kinder", mother: "mutter", father: "vater",
  sister: "schwester", brother: "bruder",
} as const;
export const familyIntent = z.strictObject({
  field: z.enum(["school", "routine", "relationship", "birthday", "names"]),
  person: z.string().trim().min(1).max(100).nullable().describe("Exact person name from the current message, or null"),
  relative: z.enum(["daughter","son","children","mother","father","sister","brother"]).nullable()
    .describe("Relationship to the current speaker, or null. Use exactly one of person and relative."),
});
export type FamilyIntent = z.infer<typeof familyIntent>;

export function mentionsName(current: string, person: string) {
  const tokens = (s: string) => key(s).match(/[\p{L}\p{M}-]+/gu) ?? [];
  const words = tokens(current), name = tokens(person);
  return name.length > 0 && words.some((_,i) => name.every((part,j) => words[i+j] === part));
}

export function namesOtherPerson(current: string, names: Iterable<string>, selected?: string) {
  for (const name of names) {
    if (key(name) !== selected && (mentionsName(current,name) || mentionsName(current,name + "s"))) return true;
  }
  return false;
}

export function resolveFamilyIntent(intent: FamilyIntent, current: string): MemoryCommand | undefined {
  const { field, person, relative } = intent;
  if (!!person === !!relative) return;
  if (person) {
    if (!mentionsName(current,person)) return;
    if (field === "birthday") return { kind: "profiles", query: { type: "birthday", name: key(person) } };
    if (field === "relationship") return { kind: "family", field: "role", person };
  }
  const relation = relative ? roles[relative] : undefined;
  if (field === "names" && relation) return { kind: "family", field: "relative", person: "", relation };
  if (field === "school" || field === "routine") return { kind: "family", field, person: person ?? "", relation };
}

export function resolveFollowUp(field: "birthday"|"relationship"|"school"|"routine", person: string): MemoryCommand {
  return field === "birthday" ? { kind: "profiles", query: { type: "birthday", name: person } }
    : { kind: "family", field: field === "relationship" ? "role" : field, person };
}
