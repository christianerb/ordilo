import type { Focus } from "./family-focus";
import { mentionsProfile, namesOtherPerson } from "./family-names";
import { key, type FamilyGraph } from "./family-graph";
import { familyFacts, matchesFact, familyFilters, routineSubject, routineDays } from "./family-context";
import { familySummary, type FamilySummary } from "./family-summary";
import { familyReference, type FamilyReference } from "./family-reference";

type LocalRead =
  | { kind: "summary"; query: FamilySummary["query"] }
  | { kind: "reference"; query: FamilyReference; language?: string }
  | { kind: "continue"; field: "birthday" | "school" | "routine"; activity?: string }
  | { kind: "clarifyPair" };

const monthName = new Intl.DateTimeFormat("de-DE", { month: "long", timeZone: "UTC" });
const months = Array.from({ length: 12 }, (_, i) => key(monthName.format(Date.UTC(2020, i))));
// Parse only complete questions. The authorized readers still resolve every
// name, relationship and reference against the current family snapshot.
export function localFamilyRead(text: string): LocalRead | undefined {
  const read = parseQuestion(text);
  if (read?.kind === "summary" && !familySummary.safeParse({ query: read.query }).success) return;
  if (read?.kind === "reference" && !familyReference.safeParse(read.query).success) return;
  return read;
}

function parseQuestion(text: string): LocalRead | undefined {
  const full = key(text).replace(/[?!.]+$/, "").replace(/ +/g, " ");
  const q = full.replace(/^und /, "");
  if (/^wie viele familienprofile (?:haben wir|sind eingetragen)$/.test(q))
    return { kind: "summary", query: { operation: "countProfiles" } };
  if (/^wie viele kinder (?:habe ich|haben wir)$/.test(q))
    return { kind: "summary", query: { operation: "countRelatives", relative: "children" } };
  const month = /^wer (?:von uns )?hat im ([\p{L}]+) geburtstag$/u.exec(q);
  if (month && months.includes(month[1]))
    return { kind: "summary", query: { operation: "birthdaysInMonth", month: months.indexOf(month[1]) + 1 } };
  const younger = /^wer ist jünger,? ([\p{L}-]+) oder ([\p{L}-]+)$/u.exec(q);
  if (younger) return { kind: "summary", query: { operation: "younger", first: younger[1], second: younger[2] } };
  if (/^wer ist (?:älter|jünger) von den beiden$/.test(q)) return { kind: "clarifyPair" };
  const participants = /^wer geht ([\p{L}]+) (?:zum )?([\p{L}-]+)$/u.exec(q);
  if (participants && routineDays.includes(participants[1]))
    return { kind: "summary", query: { operation: "participants", weekday: routineDays.indexOf(participants[1]) + 1, activity: participants[2] } };
  if (/^wann (?:wurde (?:er|sie|es) geboren|hat (?:er|sie|es) geburtstag)$/.test(q))
    return { kind: "continue", field: "birthday" };
  const birthday = /^wann ist ([\p{L}-]+)s geburtstag$/u.exec(q);
  if (birthday) return { kind: "reference", query: { field: "birthday", person: birthday[1] } };
  const school = /^wie heißt ([\p{L}-]+)s schule$/u.exec(q);
  if (school) return { kind: "reference", query: { field: "school", person: school[1] } };
  if (/^wie heißt (?:ihre|seine) schule$/.test(q)) return { kind: "continue", field: "school" };
  const routine = routineSubject(q);
  if (routine && /^(?:sie|er|es)$/.test(routine.who))
    return { kind: "continue", field: "routine", activity: routine.activity };
  const change = /^(?:und (?:(?:mein sohn|meine tochter) )?|and (?:my (?:son|daughter) )?|¿?y (?:mi (?:hijo|hija) )?|e (?:mi[oa] figli[oa] )?)([\p{L}-]{2,100})$/u.exec(full);
  const same = /^(?:kannst du mir |sag mir )?das (?:bitte )?(?:auch für ([\p{L}-]{2,100})|für ([\p{L}-]{2,100}) auch)(?: sagen)?$/u.exec(q);
  if (same) return { kind: "reference", query: { field: "previous", person: same[1] ?? same[2] } };
  if (change) {
    const language = full.startsWith("and ") ? "en" : /^¿?y /.test(full) ? "es" : full.startsWith("e ") ? "it" : "de";
    return { kind: "reference", query: { field: "previous", person: change[1] }, language };
  }
}

// The calling store must validate the focus against the current graph and memory.
export function routineContinuation(text: string, focus?: Focus) {
  if (focus?.field !== "routine") return;
  const q = key(text).replace(/[?!.]+$/, "");
  const change = /^und (?:am )?([\p{L}]+)$/u.exec(q);
  const day = change && routineDays.find(d => d === change[1] || d.slice(0,-1) === change[1]);
  if (day) return { kind: "family", field: "routine", person: focus.person, day, activity: focus.activity } as const;
  // Re-read the current record for a time question about a recurring
  // activity. Do not lose the activity filter by starting a calendar query.
  const time = /^(?:und )?(?:um wie (?:viel )?uhr|wann|wie spät) (?:ist|beginnt|startet|fängt) (?:der |die |das )?([\p{L}-]+)(?: (?:an|genau))?$/u.exec(q);
  if (time) {
    const { activity } = familyFilters("routine", time[1]);
    if (activity) return { kind: "family", field: "routine", person: focus.person, activity } as const;
  }
  if ((!focus.activity && !focus.day) || !/^(?:und )?(?:wann (?:fängt (?:das|es|der kurs) an|geht (?:das|es) los|beginnt (?:das|der kurs))|um wie viel uhr)(?: genau)?$/.test(q)) return;
  return { kind: "family", field: "routine", person: focus.person, activity: focus.activity, day: focus.day } as const;
}

// Only combine a time question with a single statement about the ride
// or the activity itself. Other clauses may be independent requests.
function routineContext(clause: string) {
  return /^(?:ich bringe|[\p{L}-]+ bringt) [\p{L}-]+ (?:zum|zur) [\p{L}-]+$/u.test(clause) ||
    /^(?:ich hole|[\p{L}-]+ holt) [\p{L}-]+ nach (?:dem|der) [\p{L}-]+ ab$/u.test(clause) ||
    /^[\p{L}-]+ wird nach (?:dem|der) [\p{L}-]+ abgeholt$/u.test(clause) ||
    /^wie passen [\p{L}-]+ und [\p{L}-]+ zusammen$/u.test(clause);
}

// Resolve only a single, explicit recurring fact. A calendar search cannot
// establish that a weekly activity is absent. Use the same scoped reader as
// the normal profile handoff and never infer a person from a partial name.
export function routineTimeRequest(text: string) {
  const q = key(text);
  const clauses = q.split(/[.!,]\s+/u);
  const question = clauses.pop()!.replace(/^und /u, "");
  if (clauses.length > 1 || (clauses.length && !routineContext(clauses[0]))) return;
  const start = /^(?:wann|um wie viel uhr|an welchem (?:wochen)?tag) (?:beginnt|startet|fängt|ist|hat) (?:[\p{L}-]+ ){0,2}[\p{L}-]+(?: an)?\?$/u;
  const recurring = /^wann geht (?:[\p{L}-]+ ){1,3}(?:immer|regelmäßig|los)\?$/u;
  if ((!start.test(question) && !recurring.test(question)) || /\bund\b/u.test(question)) return;
  if (/\b(?:abholen|abholung|nach dem|nach der|holen|abgeholt|bringen|fahrt|fahrdienst|ende|fertig|vorbei|schluss|zurück|dauer|lange|zu ende)\b/u.test(question)) return;
  if (/\b(?:heute|morgen|gestern|diesmal|nächste\w*|diese\w* woche|termin|kalender|ausfall|ausfallen|verschoben|abgesagt|nicht|kein\w*|statt|oder|wo|erinnere|aufgabe|übersetze|english|englisch)\b|\d/iu.test(q)) return;
  const { activity, day } = familyFilters("routine", q);
  if (activity) return { activity, day };
}

export function namedRoutineTime(text: string, notes: string[], graph: FamilyGraph) {
  const request = routineTimeRequest(text);
  if (!request) return;
  const facts = familyFacts(notes);
  const names = [...new Set([...graph.members.map(m => key(m.name)), ...facts.map(f => key(f.person))])];
  const people = names.filter(name => mentionsProfile(text, name, names));
  if (people.length !== 1 || namesOtherPerson(text, names, people[0])) return;
  const person = people[0];
  if (graph.members.filter(m => key(m.name) === person).length !== 1) return;
  const command = { kind: "family", field: "routine", person, ...request } as const;
  const hits = facts.filter(f => key(f.person) === person && matchesFact(f, command));
  if (hits.length === 1 && /\bum (?:[01]?\d|2[0-3])(?::[0-5]\d)? Uhr\b/iu.test(hits[0].value)) return command;
}
