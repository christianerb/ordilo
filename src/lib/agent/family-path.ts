import { selectors } from "./family-selectors";
import { z } from "zod";
import { key, partnerRole, type FamilyGraph } from "./family-graph";
import { mentionsName, namesOtherPerson } from "./family-names";

const step = z.enum(["daughter","son","children","parents","mother","father","brother","sister","siblings","partner"]);
const roles: Record<z.infer<typeof step>, string[]> = {
  daughter: ["tochter"], son: ["sohn"], children: ["tochter","sohn","kind"],
  mother: ["mutter"], father: ["vater"], parents: ["mutter","vater","elternteil"],
  brother: ["bruder"], sister: ["schwester"], siblings: ["bruder","schwester","geschwister"],
  partner: [],
};
const inverse = { children: "parents", parents: "children", siblings: "siblings", partner: "partner" } as const;

function accepts(hop: z.infer<typeof step>, role: string) {
  return hop === "partner" ? partnerRole(role) : roles[hop].includes(role);
}

// Only used to reject incomplete parses. These labels do not establish relationships.
const kinshipWords = [
  "kinder kindern töchter töchtern söhne söhnen eltern mütter müttern väter vätern brüder brüdern schwestern geschwister geschwistern",
  "daughter son child children mother father parent brother sister sibling partner wife husband",
  "hija hijo madre padre hermana hermano pareja esposa esposo",
  "figlia figlio figli figlie madre padre genitore genitori fratello sorella moglie marito",
].map(words => new Set(words.split(" ")));

// A plan cannot discard an explicit edge. Unrecognized vocabulary never grants access.
export function omittedHop(current: string, count: number) {
  const words = key(current).match(/[\p{L}\p{M}:-]+/gu) ?? [];
  // Check each vocabulary independently so homonyms cannot create extra hops.
  return kinshipWords.some((labels, locale) => {
    const recognized = (word: string) => labels.has(word) ||
      (locale === 0 && step.options.some(hop => accepts(hop,word)));
    return words.filter(word => recognized(word) ||
      recognized(word.replace(locale === 0 ? /(?:es|s|en|n)$/u : /s$/u,""))).length > count;
  });
}

export const subject = z.strictObject({
  anchor: z.string().trim().min(1).max(100).nullable().describe("Exact explicit name in this message or null for speaker"),
  steps: z.array(step).max(3).describe("Ordered from anchor to target. Empty only for a named person."),
});
export const familyPath = subject.extend({
  steps: subject.shape.steps.min(1),
  selectors: selectors.optional(),
  field: z.enum(["names","birthday","age","school","routine","relationship"]),
});

// Never infer a gender, co-parent or sibling from a shared household.
export function resolveSubject(graph: FamilyGraph, query: z.infer<typeof subject> | z.infer<typeof familyPath>, current: string) {
  const { anchor, steps } = query;
  if ("field" in query && omittedHop(current,steps.length)) return;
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
      if (edge.related_member_id === id && accepts(hop,role)) targets.add(edge.member_id);
      if (reverse && edge.member_id === id && accepts(reverse,role)) targets.add(edge.related_member_id);
    }
    if ([...targets].some(target => seen.has(target) || !graph.members.some(m => m.id === target))) return;
    candidates = graph.members.filter(m => targets.has(m.id));
  }
  if (candidates.length !== 1) return;
  const person = candidates[0];
  if (!key(person.name) || graph.members.filter(m => key(m.name) === key(person.name)).length !== 1) return;
  return person;
}
