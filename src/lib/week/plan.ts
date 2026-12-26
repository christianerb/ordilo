import { spending } from "./costs";
import { classes } from "./school";
import { settingsFor } from "./model";
import {
  type PlanEvent,
  type Planner,
  type Meal,
  type Slot,
  type Recipe,
  type Member,
  WeekError,
  weekDays,
  shift,
  norm,
  shortDate,
  slot,
} from "./model";
import { cookbook, findRecipe, exclusion } from "./catalog";
import { keyFor } from "./food";
import { prices, consume, scaled } from "./shopping";

function minutes(value: string) {
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
}
function clock(n: number) {
  return [Math.floor(n / 60), n % 60].map((v) => String(v).padStart(2, "0")).join(":");
}
export function logistics(p: Planner, events: PlanEvent[], members: Member[], day: string) {
  const member = (id: string | null) => members.find((m) => m.id === id)?.name;
  const school = classes(p, day, members);
  const schedule = [...events, ...school.schedule]
    .filter((e) => e.day === day)
    .map((e) => {
      const ride = p.rides.find((r) => r.day === day && r.event === e.id);
      const travel = ride?.travel ?? 0;
      const start = e.start ? minutes(e.start) - travel : 0;
      const end = e.end ? minutes(e.end) + travel : e.start ? minutes(e.start) + 60 + travel : 1440;
      const people = [...e.attendees, e.owner, ride?.bring, ride?.collect].filter(
        (id): id is string => !!id && !!member(id),
      );
      return {
        ...e,
        ride,
        startMin: start,
        endMin: end,
        people,
        depart: e.start && travel ? clock((start + 1440) % 1440) + (start < 0 ? " am Vortag" : "") : null,
      };
    })
    .sort((a, b) => a.startMin - b.startMin);
  const conflicts: string[] = [];
  const free: string[] = [];
  let cursor = 8 * 60;
  for (const [i, e] of schedule.entries()) {
    for (const other of schedule.slice(0, i)) {
      if (other.endMin <= e.startMin) continue;
      const overlap = [...new Set(e.people.filter((id) => other.people.includes(id)))].map(member);
      if (overlap.length) conflicts.push(overlap.join(", ") + " · " + other.title + " / " + e.title);
    }
    const until = Math.min(1200, e.startMin);
    if (until - cursor >= 60) free.push(clock(cursor) + "–" + clock(until));
    cursor = Math.max(cursor, e.endMin);
  }
  if (cursor <= 1140) free.push(clock(cursor) + "–20:00");
  const busy = schedule.some((e) => e.start && e.endMin > 17 * 60 && e.startMin < 20 * 60);
  const special = p.days.find((d) => d.day === day);
  return {
    day,
    schedule,
    away: school.away,
    conflicts,
    free,
    busy,
    special,
    people: special?.people ?? settingsFor(p, day).people,
    limit:
      special && !special.timeFromWeek
        ? special.minutes
        : Math.min(settingsFor(p, day).minutes, busy || special?.timeFromWeek === "quick" ? 15 : 180),
  };
}

export const mealAt = (p: Planner, day: string, s: Slot) =>
  p.meals.find((m) => m.day === day && m.slot === s);
export function removeMeal(p: Planner, day: string, s: Slot) {
  const prev = mealAt(p, day, s);
  if (!prev) return;
  if (prev.cooked) throw new WeekError("Das Essen ist schon gekocht.");
  if (prev.leftFrom) {
    const source = mealAt(p, prev.leftFrom, s);
    if (source && !source.cooked) source.extra = 0;
  }
  if (prev.extra) {
    const next = p.meals.find((m) => m.leftFrom === day && m.slot === s);
    if (next?.cooked) throw new WeekError("Die Reste sind bereits verbraucht.");
    p.meals = p.meals.filter((m) => m !== next);
  }
  p.meals = p.meals.filter((m) => m !== prev);
}
function requireDish(p: Planner, id: string, day: string) {
  const dish = findRecipe(p, id);
  if (!dish) throw new WeekError("Dieses Rezept fehlt.");
  const block = exclusion(dish, p, day);
  if (block) throw new WeekError("Das passt nicht zu euren Regeln. Grund – " + block);
  return dish;
}
export function place(
  p: Planner,
  day: string,
  s: Slot,
  id: string,
  people: number,
  fixed: boolean,
  extra = 0,
) {
  requireDish(p, id, day);
  removeMeal(p, day, s);
  if (extra && mealAt(p, shift(day, 1), s))
    throw new WeekError("Für morgen ist schon etwas geplant. Bitte zuerst den Platz freimachen.");
  p.meals.push({ recipe: id, day, slot: s, people, extra, fixed, cooked: false });
  if (extra)
    p.meals.push({
      recipe: id,
      day: shift(day, 1),
      slot: s,
      people: extra,
      extra: 0,
      leftFrom: day,
      fixed,
      cooked: false,
    });
}
export function cook(p: Planner, day: string, s: Slot, today: string) {
  const meal = mealAt(p, day, s);
  if (!meal || meal.cooked || day > today)
    throw new WeekError("Diesen Eintrag kannst du gerade nicht abhaken.");
  const r = requireDish(p, meal.recipe, day);
  if (meal.leftFrom) {
    if (!mealAt(p, meal.leftFrom, s)?.cooked)
      throw new WeekError("Das Essen vom Vortag ist noch nicht gekocht.");
  } else {
    for (const item of scaled(r, meal.people + meal.extra)) consume(p.pantry, item, day);
    p.pantry = p.pantry.filter((l) => l.amount > 0);
  }
  meal.cooked = true;
}

function season(day: string) {
  return ["Winter", "Frühling", "Sommer", "Herbst"][Math.floor((Number(day.slice(5, 7)) % 12) / 3)];
}
function score(
  p: Planner,
  r: Recipe,
  day: string,
  s: Slot,
  people: number,
  history: ReturnType<typeof prices>["history"],
  remaining: number,
) {
  const fields = norm([r.title, ...r.ingredients.map((i) => i.name)].join(" "));
  const review = p.reviews.find((f) => f.recipe === r.id);
  const special = p.days.find((d) => d.day === day);
  if (
    review?.rating === "meiden" ||
    p.settings.dislikes.some((d) => fields.includes(norm(d))) ||
    (special?.lunch && norm(r.title) === norm(special.lunch))
  )
    return -Infinity;
  let value = review?.rating === "gern" ? 6 : 0;
  value += r.tags.includes(season(day)) ? 3 : 0;
  const uses = p.meals.filter((m) => m.recipe === r.id && m.day >= shift(day, -10) && m.day <= shift(day, 6));
  value -= uses.reduce((n, m) => n + (m.day === day ? 80 : m.day >= shift(day, -3) ? 28 : 12), 0);
  const stock = p.pantry.map((i) => ({ ...i }));
  let known = 0,
    unknown = 0;
  for (const item of scaled(r, people)) {
    const key = keyFor(item);
    const fresh = stock.some(
      (l) => keyFor(l) === key && l.expires && l.expires >= day && l.expires <= shift(day, 2),
    );
    const need = consume(stock, item, day);
    if (need < item.amount) value += fresh ? 10 : 2;
    if (!need) continue;
    const price = history.get(key)?.at(-1)?.rate;
    if (price === undefined) unknown++;
    else known += need * price;
  }
  if (settingsFor(p, day).budget) {
    value -= known / 150 + unknown * 2;
    if (known > remaining) value -= 50;
  }
  if (s === "Abend" && special?.note && r.tags.some((t) => norm(special.note!).includes(norm(t)))) value += 8;
  return value;
}

export function fill(
  p: Planner,
  start: string,
  today: string,
  events: PlanEvent[],
  swap?: Pick<Meal, "day" | "slot">,
  schoolOnly?: Member[],
) {
  const days = weekDays(start).filter((d) => d >= today && (!swap || d === swap.day));
  const history = prices(p).history;
  // Defer removal until a viable replacement has been selected. Batch
  // meals carry a reservation for tomorrow, including its exact portions.
  const old = swap && mealAt(p, swap.day, swap.slot);
  if (!swap)
    for (const m of [...p.meals]) {
      if (
        (schoolOnly ? m.slot === "Brotdose" : !m.forSchool) &&
        days.includes(m.day) &&
        !m.fixed &&
        !m.cooked &&
        !m.leftFrom
      )
        removeMeal(p, m.day, m.slot);
    }
  const open: string[] = [];
  const rules = settingsFor(p, start);
  const selected = weekDays(start);
  let remaining = rules.budget - spending(p, (d) => selected.includes(d)).net;
  const options = cookbook(p).filter((r) => !exclusion(r, p, start));
  for (const day of days) {
    const { people: household, limit, special } = logistics(p, events, [], day);
    const people =
      old?.people ?? (schoolOnly && household ? classes(p, day, schoolOnly).schedule.length : household);
    if (!people) continue;
    for (const s of slot.options) {
      if (
        !(schoolOnly ? ["Brotdose"] : swap ? [swap.slot] : p.settings.slots).includes(s) ||
        (!swap && mealAt(p, day, s)) ||
        (s === "Mittag" && special?.lunch)
      )
        continue;
      const max = s === "Abend" ? limit : Math.min(rules.minutes, s === "Mittag" ? 45 : 15);
      const tomorrow = shift(day, 1);
      const next = logistics(p, events, [], tomorrow);
      const prep =
        !swap &&
        s === "Abend" &&
        days.includes(tomorrow) &&
        next.limit <= 15 &&
        limit > 15 &&
        next.people &&
        !mealAt(p, tomorrow, s);
      const best = options
        .filter(
          (r) =>
            r.id !== old?.recipe &&
            r.minutes <= max &&
            r.slots.includes(s) &&
            (!old?.extra || r.tags.includes("Vorkochen")),
        )
        .map((r) => ({
          r,
          score:
            score(p, r, day, s, people + (old?.extra ?? 0), history, remaining) +
            (prep && r.tags.includes("Vorkochen") ? 18 : 0),
        }))
        .sort((a, b) => b.score - a.score)[0];
      if (!best || !Number.isFinite(best.score)) {
        open.push(shortDate(day) + " " + s);
        continue;
      }
      const extra = old?.extra ?? (prep && best.r.tags.includes("Vorkochen") ? next.people : 0);
      place(p, day, s, best.r.id, people, old?.fixed ?? false, extra);
      if (schoolOnly || old?.forSchool) mealAt(p, day, s)!.forSchool = true;
      for (const i of scaled(best.r, people + extra))
        remaining -= i.amount * (history.get(keyFor(i))?.at(-1)?.rate ?? 0);
    }
  }
  if (swap && mealAt(p, swap.day, swap.slot) === old)
    throw new WeekError("Kein passender Tausch. Euer Essen bleibt stehen.");
  return open;
}
