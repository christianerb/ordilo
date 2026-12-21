import { key } from "./family-graph";
import type { Question } from "./family-context";
import type { FamilySummary } from "./family-summary";
import type { FamilyReference } from "./family-reference";

type LocalRead =
  | { kind: "summary"; query: FamilySummary["query"] }
  | { kind: "reference"; query: FamilyReference }
  | { kind: "continue"; field: "school" | "routine"; activity?: string }
  | { kind: "clarifyPair" };

const monthName = new Intl.DateTimeFormat("de-DE", { month: "long", timeZone: "UTC" });
const months = Array.from({ length: 12 }, (_, i) => key(monthName.format(Date.UTC(2020, i))));
const days = ["montags", "dienstags", "mittwochs", "donnerstags", "freitags", "samstags", "sonntags"];

const activities = new Set(["schwimmen", "training", "fußball", "musik", "ballett", "sport", "klavier", "tennis",
  "judo", "handball", "reiten", "turnen", "tanzen", "gitarre", "chor", "basketball", "hockey"]);

function routineSubject(q: string) {
  const swimming = /^wann schwimmt (.+)$/u.exec(q);
  if (swimming) return { who: swimming[1], activity: "schwimmen" };
  const match = /^(?:wann|um wie viel uhr|an welchem tag) (?:geht|hat|muss|spielt) (.+?) (?:immer |regelmäßig )?(?:zum )?([\p{L}-]+)$/u.exec(q);
  if (match && activities.has(match[2])) return { who: match[1], activity: match[2] };
}

// Parse only complete questions. The authorized readers still resolve every
// name, relationship and reference against the current family snapshot.
export function localFamilyRead(text: string): LocalRead | undefined {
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
  if (participants && days.includes(participants[1]))
    return { kind: "summary", query: { operation: "participants", weekday: days.indexOf(participants[1]) + 1, activity: participants[2] } };
  const birthday = /^wann ist ([\p{L}-]+)s geburtstag$/u.exec(q);
  if (birthday) return { kind: "reference", query: { field: "birthday", person: birthday[1] } };
  const school = /^wie heißt ([\p{L}-]+)s schule$/u.exec(q);
  if (school) return { kind: "reference", query: { field: "school", person: school[1] } };
  if (/^wie heißt (?:ihre|seine) schule$/.test(q)) return { kind: "continue", field: "school" };
  const routine = routineSubject(q);
  if (routine && /^(?:sie|er|es)$/.test(routine.who))
    return { kind: "continue", field: "routine", activity: routine.activity };
  const change = /^und ([\p{L}-]{2,100})$/u.exec(full);
  if (change) return { kind: "reference", query: { field: "previous", person: change[1] } };
}

function subject(value: string) {
  const relative = /^(?:mein|unser)e? (tochter|sohn|kind|mutter|vater|bruder|schwester)$/.exec(value);
  if (relative) return { person: "", relation: relative[1] };
  if (/^[\p{L}-]{1,100}$/u.test(value)) return { person: value };
}

export function familyDetail(q: string): Question | undefined {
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
    if (days.includes(day) && who)
      return { kind: "family", field: "routine", ...who, day };
  }
}
