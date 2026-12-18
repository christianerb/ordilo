import { key } from "./family-graph";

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
    // A first name can veto a different subject, never authorize a lookup.
    const parts = words(name);
    const candidates = parts.length > 1 ? [name,...parts.slice(0,1)] : [name];
    if (candidates.flatMap(candidate => spans(tokens,candidate,true)).some(hit => !own.some(full =>
      full.start <= hit.start && full.end >= hit.end && full.end-full.start > hit.end-hit.start))) return true;
  }
  return false;
}
