import { norm, type Planner, type Slot, WeekError, settingsFor } from "./model";
import { cookbook, findRecipe, exclusion } from "./catalog";
import { consume, scaled } from "./shopping";
import { product, quantity } from "./food";
import { foods, split, type Intent } from "./groceries";
import type { Context } from "./actions";
import { clean, type Choice } from "./talk";

export function options(
  p: Planner,
  c: Context,
  day: string,
  slot: Slot,
  people: number,
  minutes: number,
  text: string,
): Intent {
  if (!people) throw new WeekError("Für diesen Tag ist auswärts geplant. Nenne mir zuerst die Personenzahl.");
  const onlyStock = /ohne (?:einzukaufen|einkauf)|nur (?:aus dem |mit dem )?vorrat/iu.test(text);
  const limit = /\b(?:in|unter|maximal|höchstens) (\d{1,3}) min(?:uten)?\b/iu.exec(text);
  if (limit) minutes = Math.min(minutes, +limit[1] - Number(norm(limit[0]).startsWith("unter ")));
  const old = settingsFor(p, day);
  const rest = norm(clean(text))
    .replace(/\bohne (?:einzukaufen|einkauf)\b/gu, "")
    .replace(/\b(?:in|unter|maximal|höchstens) \d{1,3} min(?:uten)?\b/gu, "")
    .replace(/\b(?:kochen|essen|heute|morgen|bitte|vegetarisch|vegan)\b/gu, "")
    .replace(/\b(gluten|laktose|nuss|milch|ei)frei\b/gu, " ohne $1 ")
    .replace(/\s+/gu, " ")
    .trim();
  const terms = rest
    .split(/\bohne\b/u)
    .slice(1)
    .flatMap((s) => split(s.replace(/\s+und\s*$/u, "")));
  if (
    /\b(?:nicht|kein(?:e|en)?|außer|allerg\p{L}*|unverträg\p{L}*|\p{L}+frei)\b/iu.test(rest) ||
    terms.some((term) => !/^[\p{L}-]+$/u.test(term)) ||
    rest.endsWith("ohne")
  )
    throw new WeekError(
      "Bitte nenne die einzelnen Ausschlüsse, etwa „Was können wir ohne Milch und Ei kochen?“. Bei Allergien auch Zutaten und Spuren selbst prüfen.",
    );
  const exclude = [...old.exclude, ...terms];
  const diet = /\bvegan\b/iu.test(text)
    ? "vegan"
    : old.diet === "gemischt" && /\bvegetarisch\b/iu.test(text)
      ? "vegetarisch"
      : old.diet;
  return suggestMeals(p, c, day, slot, people, minutes, onlyStock, exclude, diet);
}

export function suggestMeals(
  p: Planner, c: Context, day: string, slot: Slot, people: number, minutes: number,
  onlyStock: boolean, exclude: string[], diet: Planner["settings"]["diet"],
): Intent {
  if (!people) throw new WeekError("Für diesen Tag ist auswärts geplant. Nenne mir zuerst die Personenzahl.");
  const old = settingsFor(p, day);
  const rules = { ...p, settings: { ...old, exclude, diet } };
  const remaining = structuredClone(p.pantry);
  const order = ["Frühstück", "Brotdose", "Mittag", "Abend"];
  for (const m of p.meals
    .filter(
      (m) =>
        m.day >= c.today &&
        !m.cooked &&
        !m.leftFrom &&
        (m.day < day || (m.day === day && order.indexOf(m.slot) < order.indexOf(slot))),
    )
    .sort((a, b) => a.day.localeCompare(b.day))) {
    const r = findRecipe(p, m.recipe);
    if (r && !exclusion(r, p, m.day))
      for (const i of scaled(r, m.people + m.extra)) consume(remaining, i, m.day);
  }
  const candidates = cookbook(p)
    .filter(
      (r) =>
        r.slots.includes(slot) &&
        !exclusion(r, rules) &&
        r.minutes <= minutes &&
        !old.dislikes.some((d) =>
          [r.title, ...r.ingredients.map((i) => i.name)].some((v) => norm(v).includes(norm(d))),
        ) &&
        p.reviews.find((f) => f.recipe === r.id)?.rating !== "meiden",
    )
    .map((r) => {
      const stock = structuredClone(remaining);
      const missing = scaled(r, people)
        .map((i) => ({ ...i, amount: consume(stock, i, day) }))
        .filter((i) => i.amount > 0);
      return { r, missing, n: r.ingredients.length - missing.length };
    })
    .filter((x) => !onlyStock || !x.missing.length)
    .sort(
      (a, b) =>
        Number(!b.missing.length) - Number(!a.missing.length) ||
        b.n - a.n ||
        a.missing.length - b.missing.length ||
        a.r.minutes - b.r.minutes,
    )
    .slice(0, 3);
  if (!candidates.length)
    throw new WeekError(
      onlyStock
        ? "Für ein ganzes Gericht reicht der eingetragene Vorrat noch nicht. „Alternativen“ zeigt kleine Ergänzungen."
        : "Dafür passt gerade kein Rezept zu euren Regeln.",
    );
  return {
    view: "day",
    only: true,
    note:
      "*Was zu eurem Vorrat passt · " +
      people +
      " Portionen*\n" +
      candidates
        .map(
          ({ r, missing, n }, k) =>
            k +
            1 +
            ". " +
            r.title +
            " · " +
            r.minutes +
            " Min. · " +
            (missing.length
              ? n +
                " von " +
                r.ingredients.length +
                " Zutaten da. Fehlt " +
                missing.slice(0, 2).map(quantity).join(", ") +
                (missing.length > 2 ? " + " + (missing.length - 2) : "")
              : "alles da"),
        )
        .join("\n") +
      "\nWelches darf ich einplanen?",
    choices: candidates.map(({ r }, k): Choice => [k + 1 + ". " + r.title.slice(0, 16), "put " + r.id]),
  };
}

export function variant(
  p: Planner,
  id: string,
  original: string | undefined,
  text: string,
): Intent | undefined {
  const match = /^(?:variante[: ]+|lieber )(.+?) statt (.+)$/iu.exec(text);
  if (!match || !original) return;
  const r = findRecipe(p, original);
  if (!r) throw new WeekError("Öffne erst ein Rezept.");
  const items = foods(match[1]);
  const before = r.ingredients.filter((i) => product(i.name) === product(match[2]));
  if (items.length !== 1 || before.length !== 1)
    throw new WeekError("Nenne genau eine neue und eine bisherige Zutat.");
  const old = before[0],
    item = items[0];
  const specify = norm(match[1]) !== norm(item.name);
  const next = specify ? item : { ...old, name: item.name };
  const title = r.title + " mit " + next.name;
  if (p.recipes.some((x) => norm(x.title) === norm(title)))
    throw new WeekError("Die Variante ist schon im Kochbuch.");
  const escaped = old.name.replace(/[.*+?^\x24{}()|[\]\\]/gu, "\\$&");
  const mention = new RegExp("(?<!\\p{L})" + escaped + "(?!\\p{L})", "giu");
  if (!r.steps.some((s) => s.match(mention)))
    throw new WeekError(
      "Diese Zutat ist in der Anleitung nicht eindeutig. Schick das angepasste Rezept als Text.",
    );
  return {
    view: "recipe",
    recipe: id,
    note:
      "Variante gespeichert. " +
      quantity(next) +
      " ersetzt " +
      quantity(old) +
      ". Bitte prüfe Garzeit, Anleitung und Allergene. Das Original bleibt erhalten.",
    cmd: {
      type: "recipe",
      value: {
        title,
        servings: r.servings,
        minutes: r.minutes,
        slots: r.slots,
        tags: r.tags,
        source: "Variante von " + r.title,
        ingredients: r.ingredients.map((i) => (i === old ? next : i)),
        steps: r.steps.map((s) => s.replace(mention, () => next.name)),
        allergens: r.allergens,
        suitable: "unbekannt",
        checked: false,
      },
    },
  };
}
