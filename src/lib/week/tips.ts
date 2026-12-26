import { type Planner, shift, weekDays, settingsFor, euro, shortDate } from "./model";
import type { Context } from "./actions";
import { spending } from "./costs";
import { shopping } from "./shopping";
import { quantity } from "./food";
import { logistics } from "./plan";
import { exclusion, findRecipe } from "./catalog";

export function reminders(p: Planner, c: Context, day: string, calendar: boolean) {
  const rows: string[] = [];
  if (calendar) {
    const events = logistics(p, c.events, c.members, day);
    for (const collision of events.conflicts) rows.push("Überschneidung · " + collision);
    for (const event of events.schedule) {
      if (event.ride && (!event.ride.bring || !event.ride.collect)) {
        const missing = [!event.ride.bring ? "Hinfahrt" : "", !event.ride.collect ? "Abholung" : ""].filter(
          Boolean,
        );
        rows.push(event.title + " · " + missing.join(" und ") + " offen");
      }
    }
    for (const m of p.meals.filter((m) => m.day === day && !m.cooked)) {
      const r = findRecipe(p, m.recipe);
      if (!r) continue;
      const block = exclusion(r, p, day);
      if (block) rows.push(m.slot + " bitte tauschen · " + block);
      else if (m.slot === "Abend" && !m.leftFrom && r.minutes > events.limit)
        rows.push(
          r.title + " dauert " + r.minutes + " Min. Heute sind " + events.limit + " Min. eingeplant.",
        );
    }
  }
  const soon = p.pantry
    .filter((l) => l.expires && l.expires >= day && l.expires <= shift(day, 1))
    .sort((a, b) => a.expires!.localeCompare(b.expires!));
  if (soon.length)
    rows.push(
      "Bald fällig · " +
        soon
          .slice(0, 3)
          .map((i) => quantity(i) + " bis " + shortDate(i.expires!))
          .join(", "),
    );
  const days = weekDays(day);
  const basket = shopping(p, c.today, days[6]);
  const mine = basket.list.filter((i) =>
    p.claims.some((r) => r.actor === c.actor && r.key === i.key && r.through >= day),
  );
  if (mine.length)
    rows.push(
      "Dein Einkauf · " +
        mine.slice(0, 4).map(quantity).join(", ") +
        (mine.length > 4 ? " + " + (mine.length - 4) : ""),
    );
  const budget = settingsFor(p, day).budget;
  if (budget && days.includes(c.today)) {
    const spent = spending(p, (d) => days.includes(d));
    const over = spent.net + basket.estimate - budget;
    if (over > 0)
      rows.push(
        "Wochenziel mit dem offenen Einkauf voraussichtlich um " +
          euro(over) +
          " überschritten. Nur bekannte Preise zählen.",
      );
  }
  return rows;
}
