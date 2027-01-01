import { z } from "zod";
import { activityLabels } from "./family-activities";
import { weekdays } from "./briefing";
import { key, profileAnswer, type FamilyGraph } from "./family-graph";
import { familyFacts, relationNames } from "./family-context";
import { familyIntent, mentionsName, roles } from "./family-intent";

const isoWeekday = z.number().int().min(1).max(7);
const name = z.string().trim().min(1).max(100);
export const familySummary = z.strictObject({
  query: z.discriminatedUnion("operation", [
    z.strictObject({ operation: z.enum(["nextBirthday","nextBirthdayWithAge","missingBirthdays","similarNames","listProfiles","youngest","oldest","countProfiles","listBirthdays","lastBirthdayInYear"]) }),
    z.strictObject({ operation: z.enum(["countRelatives","oldestRelative","youngestRelative"]).describe(
      "Use countRelatives only when a numerical quantity is requested. For the names of relatives use the single relationship reader with field names, even if the group size is given."), relative: familyIntent.shape.relative.unwrap() }),
    z.strictObject({ operation: z.literal("nextBirthdayFrom"), from: z.iso.date().describe("First included Berlin day after the requested cutoff"), withAge: z.boolean() }),
    z.strictObject({ operation: z.literal("birthdaysInMonth"), month: z.number().int().min(1).max(12) }),
    z.strictObject({ operation: z.enum(["older","younger"]), first: name, second: name }),
    z.strictObject({ operation: z.literal("participants"),
      weekday: z.union([isoWeekday, z.array(isoWeekday).min(1).max(7)]).nullable()
        .describe("Requested ISO weekday or weekdays, Monday = 1. Include every day of a requested interval. Null only without a day restriction."),
      activity: name.regex(/^[\p{L}\p{M}-]+$/u).nullable().describe("Exact activity word from the request or null") }),
  ]),
});
export type FamilySummary = z.infer<typeof familySummary>;
const unclear = "Wen genau meinst du? Bitte nenn mir die Namen.";
const missing = "Dazu finde ich keine passende Angabe.";

export function summarizeFamily({ query }: FamilySummary, current: string, graph: FamilyGraph, notes: string[], onSubject?: (name: string, routine?: { activity?: string; day?: string }) => void, now = new Date()) {
  const members = graph.members;
  const named = (person: string) => members.filter(m => key(m.name) === key(person));
  const distinct = (names: string[]) => names.every(person => named(person).length <= 1);
  switch (query.operation) {
    case "nextBirthdayFrom": {
      const first = new Date(query.from + "T12:00:00Z");
      if (first.getUTCFullYear() < 1901 || first.getUTCFullYear() > 9998) return missing;
      return profileAnswer(graph, {type: query.withAge ? "nextWithAge" : "next"}, first, now);
    }
    case "nextBirthday":
    case "nextBirthdayWithAge":
      return profileAnswer(graph, {type: query.operation === "nextBirthday" ? "next" : "nextWithAge"}, now);
    case "missingBirthdays": {
      const count = members.filter(m => !m.birthdate).length;
      return "Profile ohne Geburtsdatum: " + count + " von " + members.length + ".";
    }
    case "similarNames": {
      const groups = new Map<string, number>();
      for (const member of members) {
        const first = key(member.name.trim()).split(" ")[0];
        if (first) groups.set(first, (groups.get(first) ?? 0) + 1);
      }
      const repeated = [...groups.values()].filter(n => n > 1);
      return repeated.length
        ? "Bei " + repeated.reduce((a,b) => a+b, 0) + " Profilen stimmt der erste Namensteil mit einem anderen Profil überein. Das können verschiedene Personen sein."
        : "Ich sehe keine Profile mit gleichem ersten Namensteil.";
    }
    case "listProfiles":
    case "youngest":
    case "oldest":
      return profileAnswer(graph,{ type: query.operation === "listProfiles" ? "list" : query.operation },new Date());
    case "listBirthdays":
      return profileAnswer(graph,{ type: "dates" },new Date());
    case "lastBirthdayInYear": {
      if (!members.length || members.some(m => !m.birthdate)) return missing;
      const last = members.map(m => m.birthdate!.slice(5)).sort().at(-1);
      const names = members.filter(m => m.birthdate!.slice(5) === last).map(m => m.name);
      if (!distinct(names)) return unclear;
      return names.join(" und ") + " · " + last!.split("-").reverse().join(".") + ".";
    }
    case "countProfiles":
      if (members.length === 1) return "In Ordilo ist ein Familienprofil eingetragen.";
      return "In Ordilo sind " + members.length + " Familienprofile eingetragen.";
    case "oldestRelative":
    case "youngestRelative":
    case "countRelatives": {
      const { names, duplicate } = relationNames(familyFacts(notes),roles[query.relative],graph);
      const people = [...names.values()];
      if (duplicate || !distinct(people)) return unclear;
      if (!people.length) return missing;
      const count = "Dazu finde ich " + people.length + " " + (people.length === 1 ? "Person" : "Personen") + ".";
      if (query.operation === "countRelatives") return count;
      const dates = people.map(person => named(person)[0]?.birthdate);
      if (dates.some(date => !date)) return count + " Für den Vergleich fehlen mir Geburtsdaten.";
      const oldest = query.operation === "oldestRelative";
      const sorted = [...dates].sort();
      const target = oldest ? sorted[0] : sorted.at(-1);
      const selected = people.filter((_, index) => dates[index] === target);
      if (selected.length === 1) onSubject?.(selected[0]);
      return count + (oldest ? " Am ältesten" : " Am jüngsten") +
        (selected.length === 1 ? " ist " : " sind ") + selected.join(" und ") + ".";
    }
    case "birthdaysInMonth": {
      const matches = members.filter(m => m.birthdate && Number(m.birthdate.slice(5,7)) === query.month);
      if (!matches.length) {
        const month = new Intl.DateTimeFormat("de-DE",{month:"long",timeZone:"UTC"}).format(Date.UTC(2000,query.month-1));
        return "Für " + month + " finde ich keinen Geburtstag." +
          (members.some(m => !m.birthdate) ? " Mir fehlen noch ein paar Geburtsdaten." : "");
      }
      if (!distinct(matches.map(m => m.name))) return unclear;
      return matches.map(m => m.name + " · " + m.birthdate!.split("-").reverse().join(".")).join("\n");
    }
    case "older":
    case "younger": {
      const pair = [query.first,query.second];
      if (!pair.every(person => mentionsName(current,person)) || pair.some(person=>named(person).length>1)) return unclear;
      if (pair.some(person=>named(person).length===0)) return "Für den Vergleich fehlen mir eindeutige Geburtsdaten.";
      const [a,b] = pair.map(person => named(person)[0]);
      if (a.id === b.id) return unclear;
      if (!a.birthdate || !b.birthdate) return missing;
      if (a.birthdate === b.birthdate) return "Beide haben dasselbe Geburtsdatum.";
      const older = query.operation === "older";
      const chosen = (a.birthdate < b.birthdate) === older ? a : b;
      onSubject?.(chosen.name);
      return chosen.name + (older ? " ist älter." : " ist jünger.");
    }
    case "participants": {
      const { weekday, activity: word } = query;
      // The interpreter may use the same category as a one-person read.
      // Ground either representation in the message before consulting notes.
      const category = word && key(word);
      const label = category && Object.hasOwn(activityLabels, category)
        ? activityLabels[category as keyof typeof activityLabels] : undefined;
      if ((!weekday && !word) || (word && !mentionsName(current, word) && !(label && mentionsName(current, label)))) return missing;
      const activity = label ?? word;
      const selected = Array.isArray(weekday) ? weekday : weekday ? [weekday] : [];
      const days = new Set(selected.map(n => weekdays[n % weekdays.length] + "s"));
      const matchedDays = new Set<string>();
      const people = new Map<string,string>();
      for (const fact of familyFacts(notes)) {
        if (fact.field !== "routine") continue;
        const [, ,when,...details] = key(fact.value).split(/\s+/);
        if (days.size && !days.has(when)) continue;
        // A mention alone is not evidence of attendance. Require one positive activity.
        const tail = details.join(" ");
        if (activity && !mentionsName(tail,activity)) continue;
        const entry = /^(?:(?:um )?(?:[01]?\d|2[0-3])(?::[0-5]\d(?: uhr)?| uhr) )?(?:zum |zur )?([\p{L}\p{M}-]+)$/u.exec(tail);
        if (!entry || (activity ? entry[1] !== key(activity) : !/\d/.test(tail) && !/^[\p{Lu}]/u.test(fact.value.split(/\s+/).at(-1) ?? "")))
          return "Welche Aktivität meinst du genau? Die Notizen sind nicht eindeutig.";
        people.set(key(fact.person),fact.person);
        matchedDays.add(when);
      }
      const names = [...people.values()];
      if (!distinct(names)) return unclear;
      // A single, verified participant can be the subject of a follow-up.
      // Reuse only the filters that were actually applied to this read.
      if (names.length === 1 && named(names[0]).length === 1 && (days.size < 2 || matchedDays.size === 1))
        onSubject?.(names[0], { activity: activity ? key(activity) : undefined, day: days.size ? [...matchedDays][0] : undefined });
      return names.length ? "Dazu finde ich " + names.join(" und ") + "." : missing;
    }
  }
}
