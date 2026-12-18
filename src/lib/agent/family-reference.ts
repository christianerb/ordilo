import { z } from "zod";
import { key, type FamilyGraph } from "./family-graph";
import { familyFacts } from "./family-context";
import { mentionsName, resolveFollowUp } from "./family-intent";
import type { Focus } from "./family-focus";

const name = z.string().trim().min(1).max(100);
export const familyReference = z.strictObject({
  person: name.describe("Base name of the explicit person in this turn, without inflection"),
  possessive: name.nullable().describe("Exact possessive word with grammatical ending attached, otherwise null"),
  field: z.enum(["previous","birthday","school","relationship","routine"]),
});
export type FamilyReference = z.infer<typeof familyReference>;

export function resolveReference(query: FamilyReference, current: string,
  snapshot: { graph: FamilyGraph; revision: string }, notes: string[], memory: string | null, focus?: Focus) {
  const { graph } = snapshot;
  const person = key(query.person);
  const known = new Set([...graph.members.map(m => key(m.name)), ...familyFacts(notes).map(f => key(f.person))]);
  if (!known.has(person) || graph.members.filter(m => key(m.name) === person).length > 1) return;
  const surface = key(query.possessive ?? query.person);
  if (!mentionsName(current,surface)) return;
  if (query.possessive) {
    // Accept only an explicitly analyzed inflection of a unique known name. Never use fuzzy matching.
    // Bound s-genitives attach directly. Separate possessive markers already match the base token.
    if (surface !== person + "s") return;
    if ([...known].some(other => other !== person && surface.startsWith(other))) return;
  } else if (query.field !== "previous") return;
  if ([...known].some(other => other !== person && mentionsName(current,other))) return;
  if (query.field !== "previous") return resolveFollowUp(query.field,person);
  if (!focus?.field || focus.graph !== snapshot.revision || focus.memory !== memory ||
      !known.has(focus.person) || focus.person === person) return;
  return resolveFollowUp(focus.field,person);
}
