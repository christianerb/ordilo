import type { z } from "zod";
import { cardCopy, fillCopy } from "@/lib/agent/card-copy";
import type { Context, suggestedEdit } from "./actions";
import { quantity } from "./food";
import { type Ingredient, type Planner, WeekError, weekDays } from "./model";
import { shopping } from "./shopping";

// Build the visible proposal from the validated operation and current cart.
// Only static UI copy can be translated. All values stay on the server.
export async function describeEdit(
  plan: Planner,
  context: Context,
  edit: z.infer<typeof suggestedEdit>,
  calendar: boolean,
  language?: string,
) {
  const { labels: l, locale } = await cardCopy("shopping", language, context.actor);
  function card(confirm: string, text: string) {
    if (text.length > 960) throw new WeekError(l.tooLong);
    return { text, confirm, cancel: l.cancel };
  }
  function item(i: Ingredient) {
    if (locale === "de") return quantity(i);
    const units = {
      g: "g",
      ml: "ml",
      Stück: "×",
      Packung: l.package,
      Bund: l.bunch,
      Dose: l.can,
      EL: l.tbsp,
      TL: l.tsp,
    };
    if (i.amount === 1 && i.unit === "Stück") return i.name;
    return [i.amount.toLocaleString(locale, { maximumSignificantDigits: 15 }), units[i.unit], i.name].join(
      " ",
    );
  }
  switch (edit.type) {
    case "briefing":
      return card(l.save, edit.enabled ? l.includeMeals : l.excludeMeals);
    case "day":
      return card(l.save, (edit.value.people ? l.mealCount : l.noMeal) + "\n" +
        edit.value.day + " · " + edit.value.people);
    case "school": {
      const {member,from,start,end,subjects,pack} = edit.value;
      const child = context.members.find(m => m.id === member);
      if (!child) throw new WeekError(l.stale);
      return card(l.save, [l.schoolWeek, child.name, from + " · " + start + "–" + end, subjects.join(", "),
        ...(pack.length ? [l.bring + " · " + pack.join(", ")] : [])].join("\n"));
    }
    case "fill": {
      const days = weekDays(context.start);
      return card(
        l.plan,
        fillCopy(l.fill, { start: days[0], end: days[6] }) + (calendar ? "" : "\n" + l.noCalendar),
      );
    }
    case "claim": {
      const rows = shopping(plan, context.today, weekDays(context.start)[6]).list.filter((row) =>
        edit.keys.includes(row.key),
      );
      if (rows.length !== edit.keys.length) throw new WeekError(l.stale);
      return card(
        edit.release ? l.release : l.claim,
        (edit.release ? l.askRelease : l.askClaim) + "\n" + rows.map(item).join("\n"),
      );
    }
    case "buy":
      return card(l.buy, l.askBuy + "\n" + edit.items.map(item).join("\n"));
    case "add":
      return card(l.add, l.askAdd + "\n" + edit.items.map(item).join("\n"));
  }
}
