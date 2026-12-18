import { z } from "zod";
import { key, type FamilyGraph } from "./family-graph";
import { mentionsName, namesOtherPerson } from "./family-intent";

const step = z.enum(["daughter","son","children","parents","mother","father","brother","sister","siblings","partner"]);
const roles: Record<z.infer<typeof step>, string[]> = {
  daughter: ["tochter"], son: ["sohn"], children: ["tochter","sohn","kind"],
  mother: ["mutter"], father: ["vater"], parents: ["mutter","vater","elternteil"],
  brother: ["bruder"], sister: ["schwester"], siblings: ["bruder","schwester","geschwister"],
  partner: ["partner","partnerin","ehepartner","ehepartnerin","ehemann","ehefrau"],
};
const inverse = { children: "parents", parents: "children", siblings: "siblings", partner: "partner" } as const;

export const subject = z.strictObject({
  anchor: z.string().trim().min(1).max(100).nullable().describe("Exact explicit name in this message or null for speaker"),
  steps: z.array(step).max(3).describe("Ordered from anchor to target. Empty only for a named person."),
});
export const familyPath = subject.extend({
  steps: subject.shape.steps.min(1),
  field: z.enum(["names","birthday","school","routine","relationship"]),
});

// Never infer a gender, co-parent or sibling from a shared household.
export function resolveSubject(graph: FamilyGraph, query: z.infer<typeof subject> | z.infer<typeof familyPath>, current: string) {
  const { anchor, steps } = query;
  // Accept a genitive only for a structured relationship read. Document
  // subjects still require exact anchors. Equal spans are rejected below.
  const inflected = anchor && "field" in query && steps.length && mentionsName(current,anchor + "s");
  if (anchor ? !mentionsName(current,anchor) && !inflected : !steps.length) return;
  if (namesOtherPerson(current,graph.members.map(m => m.name),anchor ? key(anchor) : undefined)) return;
  let candidates = graph.members.filter(m => anchor ? key(m.name) === key(anchor) : m.linked_user_id === graph.actor);
  const seen = new Set<string>();
  for (const hop of steps) {
    if (candidates.length !== 1) return;
    const id = candidates[0].id;
    seen.add(id);
    const reverse = hop in inverse ? inverse[hop as keyof typeof inverse] : undefined;
    const targets = new Set<string>();
    for (const edge of graph.edges) {
      if (!edge.related_member_id) continue;
      const role = key(edge.role);
      if (edge.related_member_id === id && roles[hop].includes(role)) targets.add(edge.member_id);
      if (reverse && edge.member_id === id && roles[reverse].includes(role)) targets.add(edge.related_member_id);
    }
    if ([...targets].some(target => seen.has(target) || !graph.members.some(m => m.id === target))) return;
    candidates = graph.members.filter(m => targets.has(m.id));
  }
  if (candidates.length !== 1) return;
  const person = candidates[0];
  if (!key(person.name) || graph.members.filter(m => key(m.name) === key(person.name)).length !== 1) return;
  return person;
}
