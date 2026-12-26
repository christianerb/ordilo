import { type Ingredient, type Planner, type Recipe, WeekError, shortDate, shift } from "./model";
import { aisle, keyFor, round } from "./food";
import { exclusion, findRecipe } from "./catalog";

type Stock = Planner["pantry"];
type Receipt = Planner["receipts"][number];
const sortExpiry = (a: Stock[number], b: Stock[number]) => (a.expires ?? "z").localeCompare(b.expires ?? "z");
export function scaled(r: Recipe, count: number) {
  return r.ingredients.map((i) => ({
    ...i,
    amount: Math.max(0.001, round((i.amount * count) / r.servings)),
  }));
}
export function consume(stock: Stock, item: Ingredient, day: string) {
  let left = item.amount;
  for (const lot of stock
    .filter(
      (l) => keyFor(l) === keyFor(item) && (!l.expires || l.expires >= day) && (!l.bought || l.bought <= day),
    )
    .sort(sortExpiry)) {
    const take = Math.min(lot.amount, left);
    lot.amount = round(lot.amount - take);
    left = round(left - take);
    if (!left) break;
  }
  return left;
}

export function prices(p: Planner) {
  const history = new Map<string, { day: string; rate: number; store: string }[]>();
  const buys = new Map<string, { item: Ingredient; dates: string[] }>();
  for (const bill of [...p.receipts].sort((a, b) => a.day.localeCompare(b.day))) {
    for (const { name, unit, amount, cents } of bill.lines) {
      const food = { name, unit, amount },
        key = keyFor(food);
      const rec = buys.get(key) ?? { item: food, dates: [] as string[] };
      if (rec.dates.at(-1) !== bill.day) rec.dates.push(bill.day);
      buys.set(key, { ...rec, item: food });
      if (cents === undefined) continue;
      const series = history.get(key) ?? [];
      series.push({ day: bill.day, rate: cents / amount, store: bill.store });
      history.set(key, series);
    }
  }
  return { history, buys };
}
type Need = Ingredient & { key: string; manual: string[]; reasons: string[]; group: string };
export function shopping(p: Planner, today: string, through: string) {
  const stock = p.pantry.map((l) => ({ ...l }));
  const rows = new Map<string, Need>();
  function add({ amount, name, unit }: Ingredient, why: string, id?: string) {
    const key = keyFor({ name, amount, unit });
    const row = rows.get(key) ?? {
      key,
      name,
      unit,
      amount: 0,
      manual: [] as string[],
      reasons: [] as string[],
      group: aisle(name),
    };
    row.amount = round(row.amount + amount);
    if (id) row.manual.push(id);
    if (!row.reasons.includes(why)) row.reasons.push(why);
    rows.set(key, row);
  }
  for (const i of p.manual) add(i, i.reason ?? "Extra", i.id);
  for (const meal of p.meals
    .filter((m) => m.day >= today && m.day <= through && !m.cooked && !m.leftFrom)
    .sort((a, b) => a.day.localeCompare(b.day))) {
    const r = findRecipe(p, meal.recipe);
    if (!r || exclusion(r, p, meal.day)) continue;
    for (const i of scaled(r, meal.people + meal.extra)) {
      const amount = consume(stock, i, meal.day);
      if (amount) add({ ...i, amount }, shortDate(meal.day) + " " + r.title);
    }
  }
  const { history, buys } = prices(p);
  const list = Array.from(rows.values())
    .map((row) => {
      if (["Stück", "Dose", "Packung", "Bund"].includes(row.unit)) row.amount = Math.ceil(row.amount);
      const series = history.get(row.key);
      const last = series?.at(-1),
        prev = series?.at(-2);
      const estimate = last ? Math.round(last.rate * row.amount) : null;
      const change = last && prev ? Math.round((last.rate - prev.rate) * row.amount) : null;
      const best =
        p.offers
          .filter((o) => o.until >= today && keyFor(o) === row.key)
          .map((o) => ({
            store: o.store,
            until: o.until,
            packs: Math.ceil(row.amount / o.amount),
            cost: Math.ceil(row.amount / o.amount) * o.cents,
          }))
          .sort((a, b) => a.cost - b.cost)[0] ?? null;
      return { ...row, estimate, change, best };
    })
    .sort((a, b) => a.group.localeCompare(b.group, "de") || a.name.localeCompare(b.name, "de"));
  const restock: Ingredient[] = [];
  for (const [key, { item, dates }] of buys) {
    if (
      dates.length < 3 ||
      rows.has(key) ||
      stock.some((i) => i.amount > 0 && keyFor(i) === key && (!i.expires || i.expires >= today))
    )
      continue;
    const last = dates.at(-1)!;
    const days = Math.round((Date.parse(last) - Date.parse(dates.at(-3)!)) / 172800000);
    if (shift(last, days) <= today && shift(last, days * 3) >= today) restock.push(item);
  }
  return {
    list,
    restock,
    estimate: list.reduce((sum, r) => sum + (r.estimate ?? 0), 0),
    unknown: list.filter((r) => r.estimate === null).length,
  };
}

export function receive(p: Planner, bill: Receipt, today: string) {
  if (bill.day > today) throw new WeekError("Ein Einkauf darf nicht in der Zukunft liegen.");
  if (p.receipts.some((b) => b.id === bill.id || (bill.document && bill.document === b.document)))
    throw new WeekError("Dieser Bon ist schon erfasst.");
  const removed: Planner["manual"] = [];
  bill.lines.forEach(({ amount, name, unit }, index) => {
    const food = { name, unit, amount };
    // Explicit extras are reserved. Only unreserved quantities offset meal demand.
    for (const entry of p.manual) {
      if (!amount || keyFor(entry) !== keyFor(food)) continue;
      const take = Math.min(entry.amount, amount);
      removed.push({ ...entry, amount: take });
      amount = round(amount - take);
      entry.amount = round(entry.amount - take);
    }
    p.manual = p.manual.filter((i) => i.amount > 0);
    if (amount) p.pantry.push({ id: bill.id + "-" + index, name, unit, amount, bought: bill.day });
  });
  p.receipts.push({ ...bill, reserved: removed });
}

export function reversePurchase(p: Planner, id: string) {
  const bill = p.receipts.find((b) => b.id === id);
  if (!bill) throw new WeekError("Dieser Einkauf fehlt.");
  if (bill.refunds?.length)
    throw new WeekError("Für diesen Bon ist eine Gutschrift erfasst. Der Einkauf bleibt im Verlauf.");
  const expected = new Map<string, number>();
  const count = (i: Ingredient, factor: number) =>
    expected.set(keyFor(i), round((expected.get(keyFor(i)) ?? 0) + i.amount * factor));
  bill.lines.forEach((i) => count(i, 1));
  bill.reserved?.forEach((i) => count(i, -1));
  const ids = new Set(bill.lines.map((_, i) => id + "-" + i));
  p.pantry.filter((i) => ids.has(i.id)).forEach((i) => count(i, -1));
  if ([...expected.values()].some((n) => n !== 0))
    throw new WeekError("Der Vorrat wurde schon verändert. Bitte korrigiere ihn direkt.");
  // An extra can be replaced while its stable ID is still reserved on a receipt.
  // Validate all restorations before removing the receipt or touching stock.
  const products = new Map(p.manual.map(entry => [entry.id, keyFor(entry)]));
  for (const entry of bill.reserved ?? []) {
    const product = keyFor(entry);
    if (products.has(entry.id) && products.get(entry.id) !== product)
      throw new WeekError("Ein Produkt auf der Liste wurde ersetzt. Der Einkauf bleibt unverändert.");
    products.set(entry.id, product);
  }
  p.pantry = p.pantry.filter((i) => !ids.has(i.id));
  p.receipts = p.receipts.filter((b) => b.id !== id);
  for (const entry of bill.reserved ?? []) {
    const current = p.manual.find((i) => i.id === entry.id);
    if (current) current.amount = round(current.amount + entry.amount);
    else p.manual.push({ ...entry });
  }
}

// Multiple checkout records may match one receipt. Allocate only complete
// checkouts, preserving the original prices on each individual receipt line.
export function matchCheckmarks(receipts: Receipt[], bill: Pick<Receipt, "day" | "lines">) {
  const replace: string[] = [];
  const totals = (items: Receipt["lines"]) => {
    const byProduct = new Map<string, number>();
    for (const item of items) {
      const key = keyFor(item);
      byProduct.set(key, round((byProduct.get(key) ?? 0) + item.amount));
    }
    return byProduct;
  };
  const left = totals(bill.lines);
  for (const r of receipts) {
    if (r.day !== bill.day || r.store !== "Abgehakt" || r.lines.some((l) => l.cents !== undefined)) continue;
    const required = [...totals(r.lines)];
    if (required.some(([key, amount]) => (left.get(key) ?? 0) < amount)) continue;
    for (const [key, amount] of required) left.set(key, round(left.get(key)! - amount));
    replace.push(r.id);
  }
  return replace;
}
