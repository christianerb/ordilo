import { key } from "./family-graph";

const words = (value: string) => key(value).match(/[\p{L}\p{M}-]+/gu) ?? [];
export function isNameToken(value: string) {
  return words(value)[0] === value.toLowerCase();
}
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

// An s-genitive is valid only when it cannot also name a different household member.
export function mentionsProfile(text: string, person: string, names: readonly string[]) {
  return mentionsName(text,person) ||
    (mentionsName(text,person + "s") && !names.some(name => key(name) === key(person) + "s"));
}

export function resolveFamilyAssignee<T extends { id: string; name: string }>(
  rawName: string | null | undefined,
  members: readonly T[],
): { status: "matched"; member: T } | { status: "ambiguous"; names: string[] } | { status: "none" } {
  const target = key(rawName ?? "");
  if (!target) return { status: "none" };
  const exact = members.filter(m => key(m.name) === target);
  if (exact.length === 1) return { status: "matched", member: exact[0] };
  if (exact.length > 1) return { status: "ambiguous", names: exact.map(m => m.name) };
  const firstMatches = members.filter(m => {
    const first = words(m.name)[0];
    return first ? first === target : false;
  });
  if (firstMatches.length === 1) return { status: "matched", member: firstMatches[0] };
  if (firstMatches.length > 1) return { status: "ambiguous", names: firstMatches.map(m => m.name) };
  return { status: "none" };
}

export function namesOtherPerson(current: string, names: Iterable<string>, selected?: string) {
  const tokens = words(current);
  const own = selected ? spans(tokens,selected,true) : [];
  for (const name of names) {
    if (key(name) === selected) continue;
    // A shorter name inside a full name is not a second mention. Equal spans remain ambiguous.
    // A first name can veto a different subject, never authorize a lookup.
    const parts = words(name);
    const candidates = parts.length > 1 ? [name,...parts.slice(0,1)] : [name];
    if (candidates.flatMap(candidate => spans(tokens,candidate,true)).some(hit => !own.some(full =>
      full.start <= hit.start && full.end >= hit.end && full.end-full.start > hit.end-hit.start))) return true;
  }
  return false;
}
