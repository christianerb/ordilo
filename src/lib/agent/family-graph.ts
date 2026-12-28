import { inverseRole } from "@/lib/family/relations";
// A projection of one authorized family. IDs, never names, identify endpoints.
export type FamilyGraph = {
  members: { id: string; name: string; birthdate: string | null; linked_user_id: string | null }[];
  edges: { member_id: string; related_member_id: string | null; role: string }[];
  actor: string;
};

export const key = (text: string) => text.trim().normalize("NFC").toLocaleLowerCase("de");
export function partnerRole(role: string) {
  return inverseRole(role) === "Partner:in";
}

export const matchesRole = (role: string, wanted: string) =>
  key(role) === wanted || (partnerRole(wanted) && partnerRole(role)) || (wanted === "kinder" && ["tochter", "sohn", "kind"].includes(key(role)));

export function relatives(graph: FamilyGraph, wanted: string) {
  const self = graph.members.filter(m => m.linked_user_id === graph.actor);
  if (self.length !== 1) return [];
  const me = self[0].id;
  return graph.members.filter(m => m.id !== me && graph.edges.some(e =>
    (e.member_id === m.id && e.related_member_id === me && matchesRole(e.role, wanted)) ||
    (partnerRole(wanted) && e.member_id === me && e.related_member_id === m.id && partnerRole(e.role)) ||
    (wanted === "kinder" && e.member_id === me && e.related_member_id === m.id &&
      ["mutter","vater","elternteil"].includes(key(e.role)))));
}

export function profileQuestion(text: string) {
  const q = key(text).replace(/[?!.]+$/, "");
  if (/^(wer gehört zu (meiner|unserer) familie|welche familienmitglieder sind (in ordilo )?hinterlegt|wer ist in (meiner|unserer) familie)$/.test(q))
    return { type: "list" } as const;
  if (/^wer hat (bei uns )?als nächstes geburtstag$/.test(q)) return { type: "next" } as const;
  if (/^welche geburtstage (kennst du|sind eingetragen)( aus (meiner|unserer) familie)?$/.test(q)) return { type: "dates" } as const;
  if (/^wer ist das jüngste familienmitglied$/.test(q)) return { type: "youngest" } as const;
  const age = /^wie alt ist ([\p{L}-]+)(?: (?:jetzt|heute|ungefähr|aktuell))?$/u.exec(q);
  if (age && !/^(?:er|sie|es|mein|meine|unser|unsere)$/.test(age[1]))
    return { type: "age", name: age[1] } as const;
  const born = /^wann wurde ([\p{L} -]+) geboren$/u.exec(q);
  if (born && !/^(?:er|sie|es)$/.test(born[1])) return { type: "birthday", name: born[1] } as const;
  const birthday = /^(?:wann hat ([\p{L} -]+) geburtstag|welches geburtsdatum ist für ([\p{L} -]+) eingetragen)$/u.exec(q);
  if (birthday) return { type: "birthday", name: birthday[1] ?? birthday[2] } as const;
  const compare = /^wer ist älter,? ([\p{L} -]+) oder ([\p{L} -]+)$/u.exec(q);
  if (compare) return { type: "compare", names: compare.slice(1) } as const;
}

export function profileAnswer(graph: FamilyGraph, query: NonNullable<ReturnType<typeof profileQuestion>> | { type: "oldest" } | { type: "nextWithAge" }, now: Date, observed = now) {
  const { members } = graph;
  if (!members.length) return "Ich finde hier noch keine Familienprofile.";
  if (query.type === "list") return "In euren Familienprofilen finde ich " + members.map(m => m.name).join(", ") + ".";
  const missing = "Dafür fehlen mir noch Geburtstage in euren Profilen.";
  const ambiguous = "Wen genau meinst du? Ich kann den Namen keinem eindeutigen Profil zuordnen.";
  const date = (iso: string) => iso.split("-").reverse().join(".");
  const named = (name: string) => members.filter(m => key(m.name) === name);
  if (query.type === "birthday" || query.type === "age") {
    const found = named(query.name);
    if (found.length !== 1) return ambiguous;
    if (query.type === "age") {
      const born = found[0].birthdate;
      const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(now);
      if (!born || born > today) return missing;
      const years = Number(today.slice(0,4)) - Number(born.slice(0,4)) - Number(today.slice(5) < born.slice(5));
      return found[0].name + " ist " + years + (years === 1 ? " Jahr alt." : " Jahre alt.");
    }
    return found[0].birthdate ? found[0].name + " hat am " + date(found[0].birthdate) + " Geburtstag." : missing;
  }
  if (query.type === "compare") {
    const [a,b] = query.names.map(named);
    if (a.length !== 1 || b.length !== 1 || a[0].id === b[0].id) return ambiguous;
    const x = a[0].birthdate, y = b[0].birthdate;
    if (!x || !y) return missing;
    return x === y ? "Beide sind gleich alt." : (x < y ? a : b)[0].name + " ist älter.";
  }
  const dated = members.flatMap(m => m.birthdate ? [{ name: m.name, iso: m.birthdate }] : []);
  if (!dated.length) return missing;
  if (query.type === "dates") return dated.map(m => m.name + " · " + date(m.iso)).join("\n");
  if (query.type === "youngest" || query.type === "oldest") {
    if (dated.length !== members.length) return missing;
    const youngest = query.type === "youngest";
    const target = dated.map(m => m.iso).sort().at(youngest ? -1 : 0);
    const names = dated.filter(m => m.iso === target).map(m => m.name);
    if (names.some(name => members.filter(m => key(m.name) === key(name)).length !== 1)) return ambiguous;
    return "Am " + (youngest ? "jüngsten" : "ältesten") + " in euren Profilen " +
      (names.length === 1 ? "ist " : "sind ") + names.join(" und ") + ".";
  }
  const berlin = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" });
  const today = berlin.format(now);
  const knownBy = berlin.format(observed);
  const upcoming = dated.filter(m => m.iso <= knownBy).flatMap(m => {
    let year = Math.max(Number(today.slice(0,4)), Number(m.iso.slice(0,4)));
    const suffix = m.iso.slice(4);
    if (year === Number(today.slice(0,4)) && suffix < today.slice(4)) year++;
    while (year <= 9999 && suffix === "-02-29" && new Date(Date.UTC(year,1,29)).getUTCDate() !== 29) year++;
    if (year > 9999) return [];
    return { name: m.name, iso: year + suffix, age: year - Number(m.iso.slice(0,4)) };
  }).sort((a,b) => a.iso.localeCompare(b.iso));
  if (!upcoming.length) return missing;
  const next = upcoming[0].iso;
  if (query.type === "nextWithAge") {
    const people = upcoming.filter(m => m.iso === next);
    if (people.some(m => named(key(m.name)).length !== 1)) return ambiguous;
    return "Nächster eingetragener Geburtstag am " + date(next) + " · " +
      people.map(m => m.name + " (" + m.age + ")").join(" und ") +
      (upcoming.length < members.length ? ". Einige Geburtsdaten fehlen." : "");
  }
  return "Nächster eingetragener Geburtstag am " + date(next) + " · " +
    upcoming.filter(m => m.iso === next).map(m => m.name).join(" und ");
}
