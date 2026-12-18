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

const words = (value: string) => key(value).match(/[\p{L}\p{M}-]+/gu) ?? [];
function spans(tokens: string[], name: string, genitive: boolean) {
  const parts = words(name);
  if (!parts.length) return [];
  return tokens.flatMap((_,i) => parts.every((part,j) => tokens[i+j] === part ||
    (genitive && j === parts.length - 1 && tokens[i+j] === part + "s"))
    ? [{ start:i, end:i+parts.length }] : []);
}

export function mentionsName(current: string, person: string) {
  return spans(words(current),person,false).length > 0;
}

export function namesOtherPerson(current: string, names: Iterable<string>, selected?: string) {
  const tokens = words(current);
  const own = selected ? spans(tokens,selected,true) : [];
  for (const name of names) {
    if (key(name) === selected) continue;
    // A shorter name inside a full name is not a second mention. Equal spans remain ambiguous.
    if (spans(tokens,name,true).some(hit => !own.some(full =>
      full.start <= hit.start && full.end >= hit.end && full.end-full.start > hit.end-hit.start))) return true;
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
