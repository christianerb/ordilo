import { it, expect } from "vitest";
import { options, variant } from "./alternatives";
import { emptyPlan, planner } from "./model";
import { place } from "./plan";
import { apply, command } from "./actions";
import { findRecipe, exclusion } from "./catalog";
import { parseFood } from "./food";
const today = "2026-03-23";
const c = { id: "new", today, actor: "parent", start: today, events: [], members: [] };

it("checks actual quantities and reservations before promising a meal without shopping", () => {
  const p = emptyPlan();
  const ask = () => options(p, c, today, "Abend", 4, 45, "Was können wir heute ohne Einkauf kochen?");
  const rice = findRecipe(p, "rice")!;
  p.pantry = rice.ingredients.map((i, n) => ({ ...i, id: "lot-" + n }));
  p.pantry[0].amount -= 1;
  expect(() => ask()).toThrow(/reicht/);
  p.pantry[0].amount++;
  expect(ask().note).toContain("alles da");
  expect(ask().choices).toEqual([[expect.stringContaining("Reis"), "put rice"]]);
  place(p, today, "Mittag", "rice", 4, true);
  expect(() => ask()).toThrow(/reicht/);
  expect(p.pantry[0].amount).toBe(300);
});
it("keeps recipe variants unverified, retains declared allergens and leaves the original intact", () => {
  const p = emptyPlan();
  const original = findRecipe(p, "rice")!;
  const copy = variant(p, c.id, "rice", "Variante: Brokkoli statt Erbsen")!;
  apply(p, command.parse(copy.cmd), c);
  const r = planner.parse(p).recipes[0];
  expect(r.ingredients.find((i) => i.name === "Brokkoli")).toMatchObject(parseFood("200 g Brokkoli"));
  expect(r.steps.join(" ")).not.toContain("Erbsen");
  expect(original.steps.join(" ")).toContain("Erbsen");
  expect(exclusion(r, p)).toBe("Zutaten prüfen");
  expect(() => place(p, today, "Abend", r.id, 4, true)).toThrow(/prüfen/);
  expect(() => variant(p, "other", "rice", "Variante: Brokkoli statt Erbsen")).toThrow(/schon/);
  const second = variant(p, "lemon2", "lemon", "Variante: Limetten statt Zitronen");
  apply(p, command.parse(second?.cmd), { ...c, id: "lemon2" });
  expect(p.recipes[1].allergens).toContain("Gluten");
});
it("combines time and ingredient constraints with family rules", () => {
  const p = emptyPlan();
  p.settings.exclude = ["Nüsse"];
  const suggestion = options(
    p,
    c,
    today,
    "Abend",
    4,
    45,
    "Was können wir heute ohne Milch in 20 Minuten kochen?",
  );
  expect(suggestion.choices?.length).toBeGreaterThan(0);
  for (const [, value] of suggestion.choices ?? []) {
    const r = findRecipe(p, value.slice(4))!;
    expect(r.minutes).toBeLessThanOrEqual(20);
    expect(exclusion(r, { ...p, settings: { ...p.settings, exclude: ["Milch", "Nüsse"] } })).toBeNull();
  }
});
