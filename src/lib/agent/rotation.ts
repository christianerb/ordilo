import { z } from "zod";
import { replyLimit } from "./contracts";
import { isNameToken } from "./family-names";

const person = z.string().trim().min(1).max(20);
export const rotation = z.strictObject({
  weeks: z.number().int().min(1).max(12).nullable().describe("Copy the requested duration, including from earlier turns. Never extend it to balance the totals. Use null only for an open-ended example with no requested duration."),
  people: z.array(person).min(2).max(8).describe("Single names from the speaker, or A, B, C etc. for anonymous participants."),
  slots: z.array(z.strictObject({
    day: z.number().int().min(0).max(7).describe("ISO weekday, 1 Monday to 7 Sunday. Zero for an unnamed slot."),
    eligible: z.array(person).min(1).max(8).describe("All participants available for this slot every week. Include everyone unless restricted."),
  })).min(1).max(7).describe("One entry per weekly duty, in order. One person per duty."),
});
type Plan = z.infer<typeof rotation>;

// Each slot needs one person and each person has the same capacity.
// An augmenting path can move earlier picks when a later slot has fewer options.
export function distribute({ weeks, people, slots }: Plan & { weeks: number }) {
  const capacity = weeks * slots.length / people.length;
  if (!Number.isInteger(capacity) || new Set(people.map(p => p.normalize().toLowerCase())).size !== people.length)
    return;
  const weekdays = slots.map(s => s.day).filter(Boolean);
  if (new Set(weekdays).size !== weekdays.length) return;
  const options = slots.map(s => s.eligible.map(p => people.indexOf(p)));
  if (options.some(ids => ids.includes(-1) || new Set(ids).size !== ids.length)) return;
  const picks = people.map(() => new Set<number>());
  const width = slots.length;
  const sameWeek = (i: number, j: number) => Math.floor(i / width) === Math.floor(j / width);
  function assign(i: number, visited: Set<number>): boolean {
    // Prefer a new participant within the week, then the least busy person.
    const cost = (p: number) => Number([...picks[p]].some(j => sameWeek(i, j))) * (capacity + 1) + picks[p].size;
    const sameSlot = (p: number) => Number(picks[p].has(i - width));
    const eligible = [...options[i % width]].sort((a,b) => cost(a) - cost(b) || sameSlot(a) - sameSlot(b));
    for (const p of eligible) {
      if (visited.has(p) || picks[p].size >= capacity) continue;
      picks[p].add(i);
      return true;
    }
    for (const p of eligible) {
      if (visited.has(p)) continue;
      visited.add(p);
      for (const earlier of picks[p]) {
        if (!assign(earlier, visited)) continue;
        picks[p].delete(earlier);
        picks[p].add(i);
        return true;
      }
    }
    return false;
  }
  const assignments = Array<number>(weeks * width).fill(-1);
  for (let i = 0; i < assignments.length; i++) if (!assign(i, new Set())) return;
  picks.forEach((entries, p) => entries.forEach(i => { assignments[i] = p; }));
  return { assignments, counts: picks.map(entries => entries.size) };
}

const labels: Record<string, [string, string, string]> = {
  de: ["Vorschlag", "Woche", "Insgesamt"],
  en: ["Suggestion", "Week", "Total"],
  es: ["Propuesta", "Semana", "Total"],
  fr: ["Proposition", "Semaine", "Total"],
  it: ["Proposta", "Settimana", "Totale"],
  pt: ["Proposta", "Semana", "Total"],
};

// Format from the actual assignments. The model never gets to rewrite the counts.
export function rotationReply(plan: Plan, language: string, questions: string[]) {
  const locale = language.split("-")[0].toLowerCase();
  if (!Object.hasOwn(labels, locale)) return;
  const [title, week, total] = labels[locale];
  const words = new Intl.Segmenter(locale, { granularity: "word" });
  const supplied = new Set(questions.flatMap(q => [...words.segment(q)]
    .filter(part => part.isWordLike).map(part => part.segment)));
  const { people, slots } = plan;
  const anonymous = people.every((p,i) => p === String.fromCharCode(65 + i));
  if (!anonymous && !people.every(p => isNameToken(p) && supplied.has(p))) return;
  // With identical availability each week, any longer feasible cycle can
  // be scaled down to the first integral capacity by bipartite matching.
  let weeks = plan.weeks ?? 1;
  if (plan.weeks === null && people.length && slots.length) {
    while (weeks < people.length && (weeks * slots.length) % people.length !== 0) weeks++;
  }
  const result = distribute({ ...plan, weeks });
  if (!result) return;
  const days = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });
  const lines = Array.from({ length: weeks }, (_, w) =>
    week + " " + (w + 1) + " · " + slots.map(({ day }, s) => {
      const label = day ? days.format(Date.UTC(2024, 0, day)) : String(s + 1) + ".";
      return label + " → " + people[result.assignments[w * slots.length + s]];
    }).join(", "));
  const totals = people.map((p,i) => p + " " + result.counts[i] + "×").join(", ");
  const reply = [title, ...lines, total + " · " + totals].join("\n");
  return reply.length <= replyLimit ? reply : undefined;
}
