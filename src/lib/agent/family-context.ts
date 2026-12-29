import { activityLabels } from "./family-activities";
import { joinNames } from "@/lib/family/relations";
import { key, matchesRole, profileQuestion, relatives, type FamilyGraph } from "./family-graph";
// Derive a local index from explicit notes. No second store or automatic inference.
type Fact = { field: "school" | "role" | "routine"; person: string; value: string };
export type Question = { kind: "family"; field: Fact["field"] | "about" | "relative"; person: string; institution?: "schule" | "kita"; activity?: string; relation?: string; day?: string; schedule?: string };

function roleOf(value: string) {
  return /^(?:mein|unser)(?:e)? (Tochter|Sohn|Kind|Partnerin|Partner|Frau|Mann|Mutter|Vater|Bruder|Schwester)$/iu.exec(key(value))?.[1];
}

export function familyFacts(notes: readonly string[]): Fact[] {
  const facts: Fact[] = [];
  for (const raw of notes) {
    const note = raw.trim().replace(/[.!]$/u,"");
    const role = /^([\p{L}-]+) ist (.+)$/iu.exec(note);
    if (role && roleOf(role[2])) facts.push({ field: "role", person: role[1], value: note });
    const school = /^([\p{L}-]+) (?:geht (?:auf|in) (?:die |den |das )?|besucht (?:die |den |das )?)([\p{L} -]*(?:schule|gymnasium|kita|kindergarten)[\p{L} -]*)$/iu.exec(note);
    if (school) facts.push({ field: "school", person: school[1], value: note });
    const routine = /^([\p{L}-]+) (?:hat|geht) ((?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)s) .+$/iu.exec(note);
    if (routine) facts.push({ field: "routine", person: routine[1], value: note });
  }
  return facts;
}

export function aboutName(text: string) {
  return /^was weißt du über ([\p{L}-]+)[?!.]*$/u.exec(key(text))?.[1];
}

export function aboutPerson(name: string, notes: string[], graph?: FamilyGraph): Question | undefined {
  if (graph?.members.some(m => key(m.name) === name) || familyFacts(notes).some(f => key(f.person) === name))
    return { kind: "family", field: "about", person: name };
}

export const routineDays = ["montags", "dienstags", "mittwochs", "donnerstags", "freitags", "samstags", "sonntags"];

const activities = new Set(Object.values(activityLabels).map(key));

// Only narrow a read with unambiguous words in the current request.
export function familyFilters(field: "routine", current: string): Pick<Question, "activity" | "day">;
export function familyFilters(field: "school", current: string): Pick<Question, "institution">;
export function familyFilters(field: "routine" | "school", current: string): Pick<Question, "activity" | "day" | "institution">;
export function familyFilters(field: "routine" | "school", current: string) {
  const tokens: string[] = key(current).match(/[\p{L}\p{M}-]+/gu) ?? [];
  if (field === "school") {
    const daycare = tokens.some(t => /^(?:kita|kindergarten|daycare|kindertagesstätte)$/.test(t));
    const school = tokens.some(t => /schule$|^school$/.test(t));
    return daycare === school ? {} : { institution: daycare ? "kita" as const : "schule" as const };
  }
  const englishDays = ["monday","tuesday","wednesday","thursday","friday","saturday","sunday"];
  const days = routineDays.filter((d,i) => tokens.includes(d) || tokens.includes(d.slice(0,-1)) ||
    tokens.includes(englishDays[i]) || tokens.includes(englishDays[i] + "s"));
  const subjects = [...activities].filter(a => tokens.some(t =>
    t === a || (a === "schwimmen" && /^(?:swimming|schwimmkurs|schwimmtraining)$/.test(t)) || ["kurs", "stunde", "unterricht", "training"].some(suffix => t === a + suffix)));
  return {
    ...(days.length === 1 ? { day: days[0] } : {}),
    ...(subjects.length === 1 ? { activity: subjects[0] } : {}),
  };
}

export function routineSubject(q: string) {
  const check = /^hat (er|sie|es) (?:auch )?([\p{L}-]+)$/u.exec(q);
  if (check && activities.has(check[2])) return { who: check[1], activity: check[2] };
  const swimming = /^wann schwimmt (.+)$/u.exec(q);
  if (swimming) return { who: swimming[1], activity: "schwimmen" };
  const match = /^(?:wann|um wie viel uhr|an welchem tag) (?:geht|hat|muss|spielt) (.+?) (?:immer |regelmäßig )?(?:zum )?([\p{L}-]+)$/u.exec(q);
  if (match && activities.has(match[2])) return { who: match[1], activity: match[2] };
}

function subject(value: string) {
  const relative = /^(?:mein|unser)e? (tochter|sohn|kind|mutter|vater|bruder|schwester)$/.exec(value);
  if (relative) return { person: "", relation: relative[1] === "kind" ? "kinder" : relative[1] };
  if (/^[\p{L}-]{1,100}$/u.test(value)) return { person: value };
}

function familyDetail(q: string): Question | undefined {
  const school = /^(?:welche schule besucht (.+)|wo ist (.+) eingeschult|an welcher schule ist (.+)|(?:kannst du mir sagen,? )?welche schule (.+) besucht)$/u.exec(q);
  if (school) {
    const who = subject(school[1] ?? school[2] ?? school[3] ?? school[4]);
    if (who)
      return { kind: "family", field: "school", institution: "schule", ...who };
  }
  const routine = routineSubject(q);
  if (routine && !/^(?:sie|er|es)$/.test(routine.who)) {
    const who = subject(routine.who);
    if (who) return { kind: "family", field: "routine", ...who, activity: routine.activity };
  }
  const schedule = /^(?:was macht (.+) ([\p{L}]+)|was hat (.+) ([\p{L}]+) vor)$/u.exec(q);
  if (schedule) {
    const who = subject(schedule[1] ?? schedule[3]);
    const day = schedule[2] ?? schedule[4];
    if (routineDays.includes(day) && who)
      return { kind: "family", field: "routine", ...who, day };
  }
}

export function familyQuestion(text: string): Question | { kind: "profiles"; query: NonNullable<ReturnType<typeof profileQuestion>> } | undefined {
  const query = profileQuestion(text);
  if (query) return { kind: "profiles", query };
  const q = key(text).replace(/[?!.]+$/, "").replace(/^und /,"").replace(/ +/g," ");
  const detail = familyDetail(q);
  if (detail) return detail;
  const relative = /^(?:wie (?:heißt|heißen)|wer ist) (?:noch mal )?(?:mein|unser)e? (tochter|sohn|kinder|partner|partnerin|frau|mann|mutter|vater|bruder|schwester)$/.exec(q);
  if (relative) return { kind: "family", field: "relative", person: "", relation: relative[1] };
  const place = /^(?:(?:auf|in) welche schule geht (.+)|wo geht (.+) zur schule|wie heißt die schule (?:von (.+)|mein(?:er|es) (tochter|sohn|kind)(?:es|s)?))$/u.exec(q);
  if (place) {
    const raw = place[1] ?? place[2] ?? place[3] ?? "";
    // A name in apposition is explicit. Never drop a possessive chain or a second name.
    const person = /^(?:meine|seine|ihre|unsere) (?:schwester|tochter) ([\p{L}-]+)$/u.exec(raw)?.[1]
      ?? /^(?:mein|sein|ihr|unser) (?:bruder|sohn) ([\p{L}-]+)$/u.exec(raw)?.[1] ?? raw;
    // Reuse the same relationship vocabulary as explicit notes.
    // Normalize the possessive case only in a question, never in stored facts.
    const role = place[4] ?? roleOf(person.replace(/^(mein|unser)e[rmns] /u,"$1 "));
    const relation = role === "kind" ? "kinder" : role;
    return { kind: "family", field: "school", person: relation ? "" : person, relation };
  }
  const training = /^(?:um wie viel uhr|wann) ist ([\p{L}-]+)s schwimmtraining$/u.exec(q);
  if (training) return { kind: "family", field: "routine", person: training[1], activity: "schwimmen" };
  const schedule = /^wer hat ((?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)s um (?:[01]?\d|2[0-3])(?::[0-5]\d)? uhr [\p{L}-]+)$/u.exec(q);
  if (schedule) return { kind: "family", field: "routine", person: "", schedule: schedule[1] };
  const role = /^(?:wer ist ([\p{L}-]+) (?:bei uns|in unserer familie)|was ist ([\p{L}-]+) für mich|ist ([\p{L}-]+) (?:mein|unser)e? (?:sohn|tochter|kind|mutter|vater|bruder|schwester))$/u.exec(q);
  if (role) return { kind: "family", field: "role", person: role[1] ?? role[2] ?? role[3] };
  const kita = /^welche kita besucht ([\p{L}-]+)$/u.exec(q);
  if (kita) return { kind: "family", field: "school", institution: "kita", person: kita[1] };
}

export function relationNames(facts: Fact[], role: string, graph?: FamilyGraph) {
  const linked = graph ? relatives(graph,role) : [];
  const names = new Map(linked.map(m => [key(m.name),m.name]));
  const duplicate = names.size !== linked.length;
  for (const f of facts) {
    if (f.field === "role" && matchesRole(f.value.split(" ").at(-1)!,role)) names.set(key(f.person), f.person);
  }
  return { names, duplicate };
}

export function matchesFact(f: Fact, query: Question) {
  return (query.field === "about" || f.field === query.field) &&
    (f.field !== "school" || query.field === "about" ||
      (query.institution === "kita") === /kita|kindergarten/iu.test(f.value.slice(f.person.length))) &&
    (!query.day || key(f.value).split(" ").includes(query.day)) &&
    (!query.activity || key(f.value).split(" ").includes(query.activity));
}

export type KnowledgeGap = { person: string; field: "routine" | "school"; institution?: "schule" | "kita"; activity?: string; day?: string };

function missingDetail(query: Question, person: string) {
  const who = person ? " für " + person : "";
  if (query.schedule) return "Wer " + query.schedule + " hat, weiß ich nicht. An wen denkst du?";
  if (query.field === "school") {
    const place = query.institution === "kita" ? "Kita" : "Schule";
    if (!person) return "Die Person kann ich nicht eindeutig zuordnen. Wessen " + place + " meinst du?";
    return "Welche " + place + " " + person + " besucht, weiß ich nicht.";
  }
  if (query.field === "routine") {
    if (query.day) return person ? query.day[0].toUpperCase()+query.day.slice(1) + " finde ich" + who + " noch nichts Festes." : "Da finde ich für " + query.day + " noch nichts Festes.";
    if (query.activity) {
      const activity = query.activity[0].toUpperCase() + query.activity.slice(1);
      return "Ob und wann " + activity + who + " stattfindet, weiß ich nicht. Hast du den Plan zur Hand?";
    }
    return "Wie die Woche" + who + " aussieht, weiß ich nicht. Um welchen Tag geht’s?";
  }
  if (query.field === "relative") return "Das sehe ich in euren Angaben nicht eindeutig. Wie heißt die Person?";
  if (query.field === "role") return person ? "Wie " + person + " zu dir gehört, weiß ich nicht." : "Die Person kann ich nicht eindeutig zuordnen. Wie sie zu dir gehört, weiß ich nicht.";
  return "Über " + (person || "die Person") + " finde ich bisher nichts in deinen Notizen.";
}

export function familyAnswer(notes: string[], query: Question, graph?: FamilyGraph, onGap?: (gap: KnowledgeGap) => void) {
  const facts = familyFacts(notes);
  let name = query.person;
  const missing = (person = "") => missingDetail(query,person) +
    (graph ? "" : " Auf Familienprofile habe ich hier keinen Zugriff.");
  if (query.schedule) {
    const matches = facts.filter(f => f.field === "routine" && key(f.value) === key(f.person) + " hat " + query.schedule);
    return matches.length ? "Aus deinen Notizen\n" + matches.map(f => f.value).join("\n") : missing();
  }
  if (query.relation) {
    const { names, duplicate } = relationNames(facts,query.relation,graph);
    if (!names.size) return missing();
    if (duplicate) return "Mehrere Profile haben denselben Namen. Wen meinst du genau?";
    if (query.field === "relative") return [...names.values()].join(" und ") + ".";
    if (names.size !== 1) return "Wen meinst du genau? " + [...names.values()].join(" oder ") + "?";
    name = [...names.values()][0];
  }
  const profiles = graph?.members.filter(m => key(m.name) === key(name)) ?? [];
  if (profiles.length > 1) return "Mehrere Profile haben denselben Namen. Wen meinst du genau?";
  const hits = facts.filter(f => key(f.person) === key(name) && matchesFact(f,query));
  const lines: string[] = [];
  const stated = new Set<string>();
  if (graph && profiles.length && (query.field === "role" || query.field === "about")) {
    const person = profiles[0];
    const self = graph.members.filter(m => m.linked_user_id === graph.actor);
    let couple = false;
    const roles = new Set<string>();
    const others = new Map<string, Map<string,string>>();
    for (const edge of graph.edges.filter(e => e.member_id === person.id)) {
      const target = graph.members.find(m => m.id === edge.related_member_id);
      if (edge.related_member_id && !target) continue;
      const direct = target && self.length === 1 && target.id === self[0].id;
      if (query.field === "role" && !direct) continue;
      const role = edge.role.trim();
      if (!target) {
        roles.add(role);
      } else if (direct && key(role) === "partner:in") {
        couple = true;
      } else if (direct && /^(tochter|mutter|schwester|partnerin|ehefrau|frau|oma|tante)$/u.test(key(role))) {
        roles.add("deine " + role);
      } else if (direct && /^(kind|sohn|vater|bruder|partner|ehemann|mann|opa|onkel)$/u.test(key(role))) {
        roles.add("dein " + role);
      } else {
        const names = others.get(role) ?? new Map<string,string>();
        names.set(target.id,direct ? "dir" : target.name);
        others.set(role,names);
      }
    }
    for (const [role,targets] of others) {
      const names = [...targets.values()];
      if (new Set(names.map(key)).size !== names.length)
        return "Mehrere Profile haben denselben Namen. Wen meinst du genau?";
      roles.add(key(role) === "partner:in" ? "mit " + joinNames(names) + " zusammen" : role + " von " + joinNames(names));
    }
    if (couple) {
      const explicit = hits.filter(f => f.field === "role")
        .map(f => roleOf(f.value.slice(f.person.length + " ist ".length)))
        .filter(role => role === "partnerin" || role === "partner");
      if (explicit.length === 1) {
        roles.add(explicit[0] === "partnerin" ? "deine Partnerin" : "dein Partner");
        couple = false;
      }
    }
    for (const role of roles) stated.add(key(person.name + " ist " + role));
    if (couple && !roles.size) roles.add("mit dir zusammen");
    const clauses: string[] = [];
    // A standalone role cannot identify a child or parent.
    if (roles.size) clauses.push("ist " + joinNames([...roles]));
    if (query.field === "about" && person.birthdate) {
      const date = person.birthdate.split("-").reverse().join(".");
      if (roles.size > 1 || others.size) {
        clauses.unshift("wurde am " + date + " geboren");
      } else {
        clauses.push("wurde am " + date + " geboren");
      }
    }
    if (clauses.length) lines.push(person.name + " " + joinNames(clauses) + ".");
    if (couple && !roles.has("mit dir zusammen")) lines.push("Ihr beide seid zusammen.");
  }
  if (!hits.length && !lines.length) {
    const person = profiles[0]?.name ?? facts.find(f => key(f.person) === key(name))?.person;
    if (profiles.length === 1 && (query.field === "routine" || query.field === "school"))
      onGap?.({ person: profiles[0].name, field:query.field, institution:query.institution, activity:query.activity, day:query.day });
    return missing(person);
  }
  if ((query.field === "school" || query.field === "role") && hits.length > 1)
    return "Ich habe mehrere Angaben dazu. Welche stimmt noch?\n" + hits.map(f => "• „"+f.value+"“").join("\n");
  const statements = hits.map(f => f.field === "role"
    ? f.value.replace(/ ist (?:mein|unser)(e?) /iu, " ist dein$1 ") : f.value);
  for (const statement of statements) {
    if (!stated.has(key(statement)) && !lines.includes(statement + ".")) lines.push(statement + ".");
  }
  return lines.join("\n");
}
