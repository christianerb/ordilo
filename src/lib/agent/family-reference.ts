import { z } from "zod";
import { key, type FamilyGraph } from "./family-graph";
import { familyFacts } from "./family-context";
import { mentionsName, namesOtherPerson, resolveFollowUp } from "./family-intent";
import type { Focus } from "./family-focus";

const name = z.string().trim().min(1).max(100);
export const familyReference = z.strictObject({
  person: name.describe("Base name of the explicit person in this turn, without inflection"),
  field: z.enum(["previous","birthday","school","relationship","routine"]),
});
export type FamilyReference = z.infer<typeof familyReference>;

export function resolveReference(query: FamilyReference, current: string,
  snapshot: { graph: FamilyGraph; revision: string }, notes: string[], memory: string | null, focus?: Focus) {
  const { graph } = snapshot;
  const person = key(query.person);
  const known = new Set([...graph.members.map(m => key(m.name)), ...familyFacts(notes).map(f => key(f.person))]);
  if (!known.has(person) || graph.members.filter(m => key(m.name) === person).length > 1) return;
  if (!mentionsName(current,person)) {
    // Only the regular bound s-genitive of a verified base name. Never use fuzzy matching.
    const inflected = person + "s";
    if (!mentionsName(current,inflected) || known.has(inflected)) return;
  } else if (query.field !== "previous") return;
  if (namesOtherPerson(current,known,person)) return;
  if (query.field !== "previous") return resolveFollowUp(query.field,person,undefined,current);
  if (!focus?.field || focus.graph !== snapshot.revision || focus.memory !== memory ||
      !known.has(focus.person) || focus.person === person) return;
  if (focus.field === "routine")
    return { kind:"family", field:"routine", person, activity:focus.activity, day:focus.day } as const;
  return resolveFollowUp(focus.field,person,focus.institution);
}
