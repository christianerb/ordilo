import type { Focus } from "./family-focus";
import { key } from "./family-graph";
import { routineSubject, routineDays } from "./family-context";
import { familySummary, type FamilySummary } from "./family-summary";
import { familyReference, type FamilyReference } from "./family-reference";

type LocalRead =
  | { kind: "summary"; query: FamilySummary["query"] }
  | { kind: "reference"; query: FamilyReference }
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
  if (change) return { kind: "reference", query: { field: "previous", person: change[1] } };
}

// The calling store must validate the focus against the current graph and memory.
export function routineContinuation(text: string, focus?: Focus) {
  if (focus?.field !== "routine") return;
  const q = key(text).replace(/[?!.]+$/, "");
  const change = /^und (?:am )?([\p{L}]+)$/u.exec(q);
  const day = change && routineDays.find(d => d === change[1] || d.slice(0,-1) === change[1]);
  if (day) return { kind: "family", field: "routine", person: focus.person, day, activity: focus.activity } as const;
  if ((!focus.activity && !focus.day) || !/^(?:und )?(?:wann (?:fängt (?:das|es|der kurs) an|geht (?:das|es) los|beginnt (?:das|der kurs))|um wie viel uhr)(?: genau)?$/.test(q)) return;
  return { kind: "family", field: "routine", person: focus.person, activity: focus.activity, day: focus.day } as const;
}
