import type { Context } from "./actions";
import { baseRecipes } from "./catalog";
import { product, quantity } from "./food";
import type { Intent } from "./groceries";
import { claim, who } from "./household";
import { type Planner, weekDays } from "./model";
import { shopping } from "./shopping";

const foods = new Set(baseRecipes.flatMap((recipe) => recipe.ingredients.map((i) => product(i.name))));
export type ShoppingQuestion =
  { kind: "store" | "mine" | "free" | "all" } | { kind: "owner" | "pantry" | "short"; name: string };

// Only a shopping follow-up may turn a fragment into a product lookup.
export function shoppingQuestion(
  text: string,
  view?: string,
  questionMark = false,
): ShoppingQuestion | undefined {
  const t = text.toLowerCase();
  if (
    /^(?:ich (?:steh[e]?|bin) (?:gerade |grad )?im (?:supermarkt|laden)|bin (?:gerade |grad )?im (?:supermarkt|laden))[, .!]+(?:was fehlt(?: noch)?|was (?:brauchen wir|soll ich mitbringen)(?: noch)?)$/u.test(
      t,
    )
  )
    return { kind: "store" };
  if (t === "wer kauft was") return { kind: "all" };
  if (t === "was ist noch frei") return { kind: "free" };
  if (/^(?:was kaufe ich|was soll ich (?:noch )?einkaufen)$/u.test(t)) return { kind: "mine" };
  const owner = /^(?:und )?wer (?:kauft|besorgt|übernimmt) (?:den |die |das )?(.{1,55})$/iu.exec(text);
  if (owner) return { kind: "owner", name: owner[1] };
  const stock = /^(?:und )?haben wir (?:noch )?(.{1,55}?)(?: (im vorrat|zu ?hause|da))?$/iu.exec(text);
  if (stock && (view === "stock" || view === "shopping" || stock[2] || foods.has(product(stock[1]))))
    return { kind: "pantry", name: stock[1] };
  const short = view === "shopping" && questionMark && /^und (?:der |die |das )?(.{1,55})$/iu.exec(text);
  if (short) return { kind: "short", name: short[1] };
}

const join = new Intl.ListFormat("de-DE");
type Row = ReturnType<typeof shopping>["list"][number];
const list = (items: Row[]) =>
  join.format(
    items
      .slice(0, 4)
      .map(quantity)
      .concat(items.length > 4 ? [items.length - 4 + " weitere Dinge"] : []),
  );

export function buyer(c: Context, actor: string, item: Row) {
  const name = c.members.find((m) => m.account === actor)?.name;
  if (actor === c.actor) return "Du bringst " + quantity(item) + " mit.";
  return (name ?? "Jemand aus der Familie") + " bringt schon " + quantity(item) + " mit.";
}

export function shoppingAnswer(p: Planner, c: Context, q: ShoppingQuestion, grounded = false): Intent | undefined {
  const answer = (note: string): Intent => ({
    view: "shopping",
    only: true,
    note,
    choices: [
      ["Einkaufsliste", "shopping"],
      ["Vorrat", "stock"],
    ],
  });
  const rows = shopping(p, c.today, weekDays(c.start)[6]).list;
  if ("name" in q) {
    const matches = rows.filter((i) => product(i.name) === product(q.name));
    if (q.kind === "pantry") {
      const lots = p.pantry.filter((i) => product(i.name) === product(q.name));
      if (!lots.length && !matches.length) {
        if (!grounded && !foods.has(product(q.name))) return;
        return answer("Das weiß ich gerade nicht. In eurer Vorratsliste finde ich dazu nichts.");
      }
      const valid = lots.filter((l) => !l.expires || l.expires >= c.today);
      if (!valid.length)
        return answer(
          lots.length
            ? "Das Datum auf eurer Vorratsliste ist schon vorbei. Schau lieber kurz nach."
            : "Auf eurer Einkaufsliste steht " +
                list(matches) +
                ". Wie viel ihr noch zu Hause habt, weiß ich nicht.",
        );
      if (valid.length > 4)
        return answer("Ich sehe mehrere Packungen im Vorrat. Die Mengen stehen in der Vorratsliste.");
      return answer("Laut eurer Vorratsliste habt ihr noch " + join.format(valid.map(quantity)) + ".");
    }
    if (!matches.length) {
      const completed = p.receipts.find(
        (r) => r.day === c.today && r.lines.some((i) => product(i.name) === product(q.name)),
      );
      const item = completed?.lines.find((i) => product(i.name) === product(q.name));
      if (item) return answer(item.name + " habt ihr heute schon besorgt.");
      if (grounded || foods.has(product(q.name))) return answer("Das steht gerade nicht auf eurer Einkaufsliste.");
      return;
    }
    if (matches.length > 1)
      return answer(
        matches
          .map((i) => {
            const owner = claim(p, c.today, i.key);
            return quantity(i) + " · " + (owner ? who(c.members, c.actor, owner.actor) : "noch offen");
          })
          .join("\n"),
      );
    const row = matches[0];
    const owner = claim(p, c.today, row.key);
    if (!owner) return answer("Um " + quantity(row) + " kümmert sich bisher niemand.");
    return answer(buyer(c, owner.actor, row));
  }
  const scope = "Auf der Liste sieht man nur, wer einzelne Dinge besorgt. Wer den ganzen Wocheneinkauf übernimmt, steht dort nicht.";
  if (!rows.length && q.kind === "all") return answer("Eure Einkaufsliste ist leer. " + scope);
  if (!rows.length) return answer(q.kind === "mine"
    ? "Eure Einkaufsliste ist leer. Für einzelne Produkte ist daher niemand eingeteilt."
    : "Eure Einkaufsliste ist leer.");
  const mine = rows.filter((row) => claim(p, c.today, row.key)?.actor === c.actor);
  const free = rows.filter((row) => !claim(p, c.today, row.key));
  if (q.kind === "free")
    return answer(
      free.length
        ? "Um " + list(free) + " kümmert sich bisher niemand."
        : "Ihr habt schon alles unter euch aufgeteilt.",
    );
  if (q.kind === "mine" || q.kind === "store") {
    if (!mine.length)
      return answer(
        free.length
          ? "Wenn du magst, bring noch " + list(free) + " mit."
          : "Du musst nichts mehr mitbringen. Um den Rest kümmern sich die anderen.",
      );
    return answer(
      "Du bringst " +
        list(mine) +
        " mit." +
        (free.length ? " Um " + list(free) + " kümmert sich bisher niemand." : ""),
    );
  }
  const lines = rows.map((row) => {
    const owner = claim(p, c.today, row.key);
    return (owner ? who(c.members, c.actor, owner.actor) : "Noch offen") + " · " + quantity(row);
  });
  while (lines.join("\n").length + scope.length + 1 > 760) lines.pop();
  return answer(
    lines.join("\n") + (rows.length > lines.length ? "\nDen Rest siehst du auf der Einkaufsliste." : "") + "\n" + scope,
  );
}
