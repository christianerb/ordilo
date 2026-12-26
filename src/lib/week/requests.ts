import { classes } from "./school";
import { norm, weekDays, WeekError, type Planner, type PlanEvent } from "./model";
import { type Context } from "./actions";
import { cents, split, type Intent } from "./groceries";
import { numberOf, peopleWord, names, dayWord } from "./talk";

const planStart =
  /^(?:(?:plan(?:e)?|mach|erstelle?) (?:mir |uns )?(?:bitte )?(?:(?:das |unser |den |einen )?(?:essen|essensplan|wochenmenü|wochenessen) )?(?:für )?(?:die )?|wir sind )?(diese|nächste) woche(?: sind wir)?(?:[,:]|\s)\s*(.+)$/iu;
const weekDay = new RegExp("^(?:am )?(" + names.join("|") + ") (.+)$", "iu");
const people = new RegExp(
  "^(?:(?:wir sind |sind wir |für )?" +
    peopleWord +
    "(?: personen| leute| portionen)?|(?:wir sind |sind wir )?zu (zweit|dritt|viert|fünft|sechst|siebt|acht|neunt|zehnt))$",
  "iu",
);
const count = (part: string) => {
  const m = people.exec(norm(part));
  if (!m) return;
  return m[1]
    ? numberOf(m[1])
    : 2 +
        ["zweit", "dritt", "viert", "fünft", "sechst", "siebt", "acht", "neunt", "zehnt"].indexOf(norm(m[2]));
};
export function weekRequest(t: string) {
  return (
    planStart.test(t) &&
    (/(?:essen|wochenmenü|vegan|vegetarisch|portionen|kochen)/iu.test(t) ||
      (/^(?:plan|mach|erstelle)/iu.test(t) && /auswärts|ohne |euro|€/iu.test(t)))
  );
}
export function planRequest(p: Planner, c: Context, text: string): Intent | undefined {
  if (!weekRequest(text)) return;
  const match = planStart.exec(text)!;
  const days = weekDays(c.start);
  const rules = { ...p.weeks.find((w) => w.start === days[0]), start: days[0] };
  const parts = match[2].split(/\s*(?:;|,(?!\d)|\n)\s*/u).map((s) => s.trim());
  const specials = new Map<string, string>();
  const seen = new Set<string>();
  const once = (key: string) => {
    if (seen.has(key))
      throw new WeekError(
        "Zwei Angaben passen nicht zusammen. Bitte nenne jeden Tag und jede Vorgabe einmal.",
      );
    seen.add(key);
  };
  for (const part of parts) {
    const t = norm(part);
    const number = count(t);
    const cost =
      /^(?:mit |budget |höchstens |maximal |für )?(\d+(?:[.,]\d{1,2})?)\s*(?:€|euro)(?: budget)?$/u.exec(t);
    const limit = /^(?:höchstens |maximal )?(\d{1,3}) min(?:uten)?(?: kochen)?$/u.exec(t);
    const special = weekDay.exec(part);
    if (number) {
      once("people");
      rules.people = number;
    } else if (cost) {
      once("budget");
      rules.budget = cents(cost[1]);
    } else if (limit) {
      once("minutes");
      rules.minutes = +limit[1];
    } else if (t === "vegetarisch" || t === "vegan") {
      once("diet");
      rules.diet = t;
    } else if (t.startsWith("ohne ") && !/\b(?:aber|doch|oder|außer|statt|nicht)\b/iu.test(t)) {
      rules.exclude = Array.from(new Set([...(rules.exclude ?? []), ...split(part.slice(5))]));
    } else if (special) {
      const day = days[names.findIndex((n) => norm(n) === norm(special[1]))];
      once(day);
      specials.set(day, special[2]);
    } else
      throw new WeekError(
        "Ich konnte nicht alles zuordnen. Bisher ist nichts geändert. Versuch „Plane nächste Woche für vier, Dienstag Training, Donnerstag auswärts, vegetarisch, 80 Euro“.",
      );
  }
  const changes: Planner["days"] = [];
  for (const [day, detail] of specials) {
    const prior = p.days.find((d) => d.day === day);
    const v = {
      day,
      peopleFromWeek: true,
      timeFromWeek: "normal" as const,
      minutes: rules.minutes ?? p.settings.minutes,
      people: rules.people ?? p.settings.people,
      ...prior,
    };
    const t = norm(detail);
    const head = names[days.indexOf(day)] + " ";
    const n = count(t);
    if (n !== undefined) changes.push({ ...v, peopleFromWeek: false, people: n });
    else if (/^(?:essen wir |sind wir )?(?:auswärts|nicht da|weg|bei (?:oma|opa|den großeltern))$/u.test(t))
      changes.push({ ...v, peopleFromWeek: false, people: 0, note: head + detail });
    else if (/^(?:training|fußball|sport|lange schule|spät|schnell|wenig zeit)$/u.test(t))
      changes.push({
        ...v,
        timeFromWeek: "quick",
        minutes: Math.min(15, v.minutes),
        note: head + detail + " · bis 15 Min.",
      });
    else
      throw new WeekError(
        "Was bedeutet „" +
          head +
          detail +
          "“ fürs Essen? Schreib zum Beispiel „" +
          head +
          "auswärts“ oder „" +
          head +
          "schnell“. Der Plan bleibt unverändert.",
      );
  }
  return { view: "meals", cmd: { type: "planWeek", rules, days: changes } };
}
export const selfRide = new RegExp(
  "^ich (bringe?|hole?) (.+?) (?:am )?(" + dayWord + ") (?:vom|zum|zur|von der|von dem) (.+?)(?: ab)?$",
  "iu",
);
export function rideRequest(p: Planner, c: Context, text: string, day: string): Intent | undefined {
  const m = selfRide.exec(text);
  if (!m) return;
  const self = c.members.filter((v) => v.account === c.actor);
  const child = c.members.filter((v) => norm(v.name) === norm(m[2]));
  if (self.length !== 1 || child.length !== 1)
    throw new WeekError(
      "Ich brauche eindeutige Familienprofile für euch beide. Die Fahrt bleibt unverändert.",
    );
  const events: PlanEvent[] = [...c.events, ...classes(p, day, c.members).schedule].filter(
    (e) => e.day === day && e.attendees.includes(child[0].id) && norm(e.title).includes(norm(m[4])),
  );
  if (events.length !== 1)
    throw new WeekError("Ich finde für diese Person keinen eindeutigen Termin. Öffne „Fahrdienst“ im Chat.");
  const event = events[0].id;
  const current = p.rides.find((r) => r.day === day && r.event === event);
  const kind = norm(m[1]).startsWith("bring") ? "bring" : "collect";
  const value = current
    ? { ...current }
    : { day, event, bring: null, collect: null, travel: 0, pack: events[0].schoolPack ?? [] };
  if (value[kind] && value[kind] !== self[0].id)
    throw new WeekError("Diese Fahrt ist bereits vergeben. „Fahrdienst“ zeigt die Aufteilung.");
  value[kind] = self[0].id;
  return { view: "calendar", cmd: { type: "ride", value } };
}
