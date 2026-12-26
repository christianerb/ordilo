import { spending } from "./costs";
import type { MobileWeek } from "../../../packages/week-client/src/mobile";
import { who, claim, activity } from "./household";
import { createHmac } from "node:crypto";
import { resolveFamilyMemoryKey } from "@/lib/family-memory/store";
import type { Snapshot } from "./store";
import type { Context } from "./actions";
import { settingsFor, weekDays, slot, shift } from "./model";
import { cookbook, exclusion } from "./catalog";
import { logistics, mealAt } from "./plan";
import { shopping } from "./shopping";

export function weekView({ plan: p, revision, legacy }: Snapshot, c: Context, notice?: string) {
  const days = weekDays(c.start);
  const month = (days.includes(c.today) ? c.today : c.start).slice(0, 7);
  const monthCosts = spending(p, (d) => d.startsWith(month));
  const weekCosts = spending(p, (d) => days.includes(d));
  const recipes = cookbook(p).map((r) => ({
    ...r,
    blocked: exclusion(r, p, c.start),
    rating: p.reviews.find((f) => f.recipe === r.id),
  }));
  const cart = shopping(p, c.today, days[6]);
  const key = resolveFamilyMemoryKey();
  if (!key) throw new Error("Missing planner key");
  // Checkmarks can wait on a shared device without storing cleartext products.
  const list = cart.list.map((i) => ({
    ...i,
    owner: claim(p, c.today, i.key) ? who(c.members, c.actor, claim(p, c.today, i.key)!.actor) : null,
    mine: claim(p, c.today, i.key)?.actor === c.actor,
    ticket: createHmac("sha256", Buffer.from(key, "hex"))
      .update(
        JSON.stringify([
          "week-ticket-v1",
          c.actor,
          revision,
          legacy,
          days[6],
          i.key,
          i.amount,
          i.manual,
          i.reasons,
        ]),
      )
      .digest("hex"),
  }));
  return {
    revision,
    legacy,
    notice,
    today: c.today,
    start: days[0],
    through: days[6],
    settings: p.settings,
    weekRules: p.weeks.some((w) => w.start === days[0]) ? settingsFor(p, c.start) : undefined,
    members: c.members.map(({ id, name }) => ({ id, name })),
    changes: activity(p, c.members, c.actor).reverse().slice(0, 12),
    briefing: p.briefings.includes(c.actor),
    recipes,
    manual: p.manual.map(({ id, name, amount, unit, reason }) => ({ id, name, amount, unit, reason })),
    days: days.map((day) => {
      const calendar = logistics(p, c.events, c.members, day);
      return {
        ...calendar,
        meals: slot.options.flatMap((s) => {
          const m = mealAt(p, day, s);
          if (!m) return [];
          const recipe = recipes.find((r) => r.id === m.recipe);
          return [
            {
              ...m,
              title: recipe?.title ?? "Rezept fehlt",
              minutes: recipe?.minutes ?? 0,
              blocked: recipe ? recipe.blocked : "Fehlt",
            },
          ];
        }),
      };
    }),
    cart: { ...cart, list },
    pantry: [...p.pantry].sort((a, b) => (a.expires ?? "z").localeCompare(b.expires ?? "z")),
    expiring: p.pantry.filter((l) => l.expires && l.expires >= c.today && l.expires <= shift(c.today, 2))
      .length,
    offers: p.offers.filter((o) => o.until >= c.today),
    receipts: p.receipts
      .slice(-25)
      .reverse()
      .map(({ id, day, store, lines, refunds }) => ({
        id,
        day,
        store,
        lines,
        credits: refunds?.map(({ day, cents }) => ({ day, cents })),
      })),
    month,
    monthCosts,
    weekCosts,
    spentMonth: monthCosts.net,
    spentWeek: weekCosts.net,
  } satisfies MobileWeek & Record<string, unknown>;
}
export type WeekView = ReturnType<typeof weekView>;
