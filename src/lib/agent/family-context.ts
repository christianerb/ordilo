// Derive a local index from explicit notes. No second store or automatic inference.
type Fact = { field: "school" | "role" | "routine"; person: string; value: string };
type Question = { kind: "family"; field: Fact["field"]; person: string; activity?: string };

export function familyFacts(notes: readonly string[]): Fact[] {
  const facts: Fact[] = [];
  for (const raw of notes) {
    const note = raw.trim().replace(/[.!]$/u,"");
    const role = /^([\p{L}-]+) ist (?:mein|unser)(?:e)? (Tochter|Sohn|Kind|Partnerin|Partner|Frau|Mann|Mutter|Vater|Bruder|Schwester)$/iu.exec(note);
    if (role) facts.push({ field: "role", person: role[1], value: note });
    const school = /^([\p{L}-]+) (?:geht (?:auf|in) (?:die |den |das )?|besucht (?:die |den |das )?)([\p{L} -]*(?:schule|gymnasium|kita|kindergarten)[\p{L} -]*)$/iu.exec(note);
    if (school) facts.push({ field: "school", person: school[1], value: note });
    const routine = /^([\p{L}-]+) (?:hat|geht) ((?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)s) .+$/iu.exec(note);
    if (routine) facts.push({ field: "routine", person: routine[1], value: note });
  }
  return facts;
}

export function familyQuestion(text: string): Question | undefined {
  const role = /^wer ist ([\p{L}-]+) (?:bei uns|in unserer familie)[?!.]*$/iu.exec(text);
  if (role) return { kind: "family", field: "role", person: role[1] };
  const school = /^welche (?:schule|kita) besucht ([\p{L}-]+)[?!.]*$/iu.exec(text);
  if (school) return { kind: "family", field: "school", person: school[1] };
  const routine = /^wann hat ([\p{L}-]+) (?:immer |regelmäßig )?(schwimmen|training|fußball|musik|ballett|sport|klavier|tennis)[?!.]*$/iu.exec(text);
  if (routine) return { kind: "family", field: "routine", person: routine[1], activity: routine[2].toLowerCase() };
}

export function familyAnswer(notes: string[], query: Question) {
  const hits = familyFacts(notes).filter(f => f.person.toLowerCase() === query.person.toLowerCase() &&
    f.field === query.field && (!query.activity || f.value.toLowerCase().split(" ").includes(query.activity)));
  if (!hits.length) return "Dazu habe ich keine passende Familiennotiz. Mit „Merk dir“ kannst du mir das sagen.";
  if (query.field !== "routine" && hits.length > 1) return "Ich habe mehrere Angaben dazu. Welche stimmt noch?\n" + hits.map(f => "• "+f.value).join("\n");
  return "So hast du es mir gesagt\n"+hits.map(f => "„"+f.value+"“").join("\n");
}
