import { it, expect } from "vitest";
import { fill, mealAt, place, removeMeal, cook, logistics } from "./plan";
import { baseRecipes, exclusion } from "./catalog";
import { shopping, receive, reversePurchase } from "./shopping";
import { parseFood } from "./food";
import { emptyPlan, planner, type PlanEvent } from "./model";

const mo = "2026-03-23",
  tu = "2026-03-24",
  we = "2026-03-25";
const training: PlanEvent = {
  id: "soccer",
  title: "Training",
  start: "16:00",
  end: "19:00",
  day: tu,
  attendees: ["child"],
  owner: null,
  location: null,
  document: null,
};
it("prepares enough for six on a busy evening and only counts ingredients once", () => {
  const p = emptyPlan();
  p.days.push({ day: tu, people: 6, minutes: 10 }, { day: we, people: 0, minutes: 45 });
  fill(p, mo, mo, [training]);
  expect(mealAt(p, mo, "Abend")?.extra).toBe(6);
  expect(mealAt(p, tu, "Abend")?.leftFrom).toBe(mo);
  expect(mealAt(p, we, "Abend")).toBeUndefined();
  expect(shopping(p, mo, mo)).toEqual(shopping(p, mo, tu));
  expect(() => cook(p, tu, "Abend", tu)).toThrow();
  cook(p, mo, "Abend", mo);
  cook(p, tu, "Abend", tu);
  expect(shopping(p, tu, tu).list).toEqual([]);
  expect(() => removeMeal(p, mo, "Abend")).toThrow();
});
it("respects portion changes, expiry and manual extras during swaps and checkout", () => {
  const p = emptyPlan();
  place(p, mo, "Abend", "rice", 2, true);
  place(p, tu, "Abend", "rice", 4, true);
  p.pantry.push({ ...parseFood("300 g Reis"), id: "l", expires: mo });
  p.manual.push({ ...parseFood("100 g Reis"), id: "m" });
  const row = () => shopping(p, mo, tu).list.find((i) => i.name === "Reis");
  expect(row()?.amount).toBe(400);
  const bill = { id: "r", store: "Markt", day: mo, lines: [{ ...parseFood("400 g Reis"), cents: 100 }] };
  receive(p, bill, mo);
  expect(row()).toBeUndefined();
  expect(() => receive(p, bill, mo)).toThrow();
  reversePurchase(p, "r");
  expect(row()?.amount).toBe(400);
  fill(p, mo, mo, []);
  expect(row()?.amount).toBe(400);
  place(p, tu, "Abend", "beans", 4, true);
  expect(row()?.amount).toBe(100);
  expect(planner.safeParse(p).success).toBe(true);
});
it("blocks unsafe and unchecked recipes even for explicit requests and old meals", () => {
  const p = emptyPlan();
  place(p, mo, "Abend", "eggs", 4, true);
  p.settings.exclude = ["Ei", "Gluten", "Milch", "Sesam"];
  p.settings.diet = "vegan";
  expect(() => place(p, tu, "Abend", "wrap", 4, true)).toThrow();
  expect(() => cook(p, mo, "Abend", mo)).toThrow();
  expect(shopping(p, mo, mo).list).toHaveLength(0);
  expect(exclusion({ ...baseRecipes[1], checked: false }, p)).toBeTruthy();
  expect(exclusion(baseRecipes[1], p)).toBeNull();
  p.settings.slots = ["Frühstück", "Abend"];
  expect(fill(p, mo, mo, []).length).toBeGreaterThan(0);
  expect(p.meals.filter((m) => m.day !== mo).every((m) => m.slot === "Abend")).toBe(true);
});
it("compares whole packs to actual normalized historical prices and suggests refills", () => {
  const p = emptyPlan();
  for (const day of ["2026-03-02", "2026-03-09", "2026-03-16"])
    p.receipts.push({
      id: day,
      day,
      store: "Kiosk",
      lines: [{ ...parseFood("1 l Milch"), cents: day.endsWith("16") ? 120 : 100 }],
    });
  expect(shopping(p, mo, mo).restock[0]?.name).toBe("Milch");
  p.manual.push({ ...parseFood("1,5 l Milch"), id: "l" }, { ...parseFood("Brot"), id: "b" });
  p.offers.push({ ...parseFood("1 l Milch"), id: "o", cents: 90, until: mo, store: "Hof" });
  const cart = shopping(p, mo, mo);
  expect(cart.list.find((i) => i.name === "Milch")).toMatchObject({
    estimate: 180,
    change: 30,
    best: { packs: 2, cost: 180 },
  });
  expect(cart.unknown).toBe(1);
  expect(cart.restock).toHaveLength(0);
});
it("flags travel collisions for shared drivers and ignores a deleted event", () => {
  const p = emptyPlan();
  p.rides.push({ day: tu, event: "soccer", bring: "adult", collect: null, travel: 30, pack: ["Schuhe"] });
  const members = [{ id: "adult", name: "Anna" }];
  const other = {
    ...training,
    id: "doc",
    title: "Arzt",
    start: "15:00",
    end: "15:45",
    owner: "adult",
    attendees: [],
  };
  const d = logistics(p, [training, other], members, tu);
  expect(d.schedule[1].depart).toBe("15:30");
  expect(d.limit).toBe(15);
  expect(d.conflicts).toEqual(["Anna · Arzt / Training"]);
  expect(logistics(p, [other], members, tu).conflicts).toHaveLength(0);
});

it("applies extra exclusions only to the requested week and keeps stronger family constraints", () => {
  const p = emptyPlan();
  p.settings.diet = "vegan";
  p.settings.exclude = ["Sesam"];
  p.weeks = [{ start: mo, diet: "vegetarisch", exclude: ["Erdnüsse", "Ei"] }];
  const sample = {
    ...baseRecipes[0],
    suitable: "vegan" as const,
    allergens: [],
    title: "Test",
    ingredients: [parseFood("Erdnussmus")],
  };
  expect(exclusion(sample, p, mo)).toBe("Erdnüsse");
  expect(exclusion(sample, p, "2026-03-30")).toBeNull();
  expect(exclusion({ ...sample, ingredients: [parseFood("Eiernudeln")] }, p, mo)).toBe("Ei");
  expect(exclusion({ ...sample, ingredients: [parseFood("Reis")] }, p, mo)).toBeNull();
  expect(exclusion({ ...sample, ingredients: [parseFood("Tahini")] }, p, mo)).toBe("Sesam");
  expect(exclusion({ ...sample, ingredients: [parseFood("Reis")], suitable: "vegetarisch" }, p, mo)).toBe(
    "Ernährungsweise",
  );
});

it("keeps the fixed batch, serving sizes and next dinner intact across swaps", () => {
  const p = emptyPlan();
  place(p, mo, "Abend", "stew", 3, true, 6);
  fill(p, mo, mo, [], { day: mo, slot: "Abend" });
  expect(mealAt(p, mo, "Abend")).toMatchObject({ recipe: "soup", people: 3, extra: 6, fixed: true });
  expect(mealAt(p, tu, "Abend")).toMatchObject({ recipe: "soup", people: 6, leftFrom: mo, fixed: true });
  expect(shopping(p, mo, tu)).toEqual(shopping(p, mo, mo));
  p.settings.minutes = 10;
  const before = structuredClone(p.meals);
  expect(() => fill(p, mo, mo, [], { day: mo, slot: "Abend" })).toThrow(/kein passender Tausch/i);
  expect(p.meals).toEqual(before);
});
it("keeps a busy calendar evening short when only portions override the weekly default", () => {
  const p = emptyPlan();
  p.days.push({ day: tu, minutes: 45, people: 6, timeFromWeek: "normal" });
  expect(logistics(p, [training], [], tu).limit).toBe(15);
  expect(logistics(p, [], [], tu).limit).toBe(45);
});

it.each(["1 Stück Brot", "1 l Saft", "1 Stück Milch"])("does not restore milk into %s after a partial checkout", replacement => {
  const p = emptyPlan();
  p.manual.push({ ...parseFood("2 l Milch"), id: "extra" });
  receive(p, { id: "r", day: mo, store: "Markt", lines: [parseFood("1 l Milch"), parseFood("1 kg Reis")] }, mo);
  Object.assign(p.manual[0], parseFood(replacement));
  const before = structuredClone(p);
  expect(() => reversePurchase(p, "r")).toThrow("ersetzt");
  expect(p).toEqual(before);
  Object.assign(p.manual[0], parseFood("1 l Milch"));
  reversePurchase(p, "r");
  expect(p.manual).toEqual([{ ...parseFood("2 l Milch"), id: "extra" }]);
});
