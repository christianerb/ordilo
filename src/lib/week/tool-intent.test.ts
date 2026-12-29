import { expect, it } from "vitest";
import { toolIntent } from "./tool-intent";
import { emptyPlan } from "./model";
import { converse } from "./conversation";
import { shopping } from "./shopping";

it("asks before checking a different quantity, then buys the whole displayed line", () => {
  const p = emptyPlan();
  p.manual.push({ id: "milk", name: "Milch", amount: 2, unit: "Stück" });
  const c = { today: "2026-03-23", start: "2026-03-23", actor: "anna", id: "purchase", events: [], members: [] };
  const choice = toolIntent(p, c, { kind: "groceries", input: {
    action: "bought", items: [{ name: "Milch", amount: 1, unit: "Stück" }],
  } }, "Milch liegt im Wagen");
  expect(choice.cmd).toBeUndefined();
  expect(choice.note).toContain("2");
  expect(choice.note).toContain("Milch");
  expect(choice.choices?.[0][1]).toBe("buy 0");
  const result = converse(p, c, "", true, undefined, choice.choices![0][1]);
  expect(result?.changed).toBe(true);
  expect(shopping(result!.plan, c.today, c.today).list).toHaveLength(0);
  expect(p.manual[0].amount).toBe(2);
});

const today = "2026-03-23";
const ctx = { today, start: today, actor: "user", id: "turn", events: [],
  members: [{ id: "partner", name: "Ravi", account: "other" }] };
const item = (name: string) => ({ name, amount: 1, unit: "Stück" as const });
it.each(["pantry", "owner", "add", "bought", "claim", "release"] as const)(
  "permits only exact single-product lookups by reference for %s", action => {
    const read = (name: string) => toolIntent(emptyPlan(), ctx, {
      kind: "groceries", input: { action, items: [item(name)] },
    }, "Und davon?", "Roter Reis");
    expect(() => read("Reis")).toThrow();
    expect(() => read("Weizen")).toThrow();
    if (action === "owner" || action === "pantry") expect(read("Roter Reis").cmd).toBeUndefined();
    else expect(() => read("Roter Reis")).toThrow();
  },
);

it.each([
  ["Ei", "Wir brauchen beim Einkauf Spinat"],
  ["Reis", "Wie hoch ist der Preis?"],
  ["Milch", "Die Hafermilch ist leer"],
  ["Tee", "Teelichter fehlen"],
])("does not turn part of another word into a product · %s", (name, text) => {
  expect(() => toolIntent(emptyPlan(), ctx, { kind: "groceries",
    input: { action: "add", items: [item(name)] } }, text)).toThrow("Welche Produkte");
});

it.each([
  ["Bananen", "🍌 Bitte BANANEN!"],
  ["Öl", "Öl, Pfeffer und Salz fehlen."],
  ["Tofu natur", "We're out of Tofu natur."],
  ["Crème fraîche", "Il manque de la crème fraîche."],
])("accepts a complete source span · %s", (name, text) => {
  expect(toolIntent(emptyPlan(), ctx, { kind: "groceries",
    input: { action: "add", items: [item(name)] } }, text).cmd).toEqual({ type: "add", items: [item(name)] });
});

it("shares claim conflicts and alternative offers with the existing shopping flow", () => {
  const p = emptyPlan();
  p.manual.push({ id: "1", ...item("Kaffee") }, { id: "2", ...item("Linsen") });
  const rows = shopping(p, today, today).list;
  p.claims.push({ key: rows.find(row => row.name === "Kaffee")!.key, actor: "other", through: today });
  const snapshot = structuredClone(p);
  const items = [item("Kaffee")];
  const claim = toolIntent(p, ctx, { kind: "groceries", input: { action: "claim", items } }, "Ich besorge Kaffee");
  expect(claim.cmd).toBeUndefined();
  expect(claim.note).toContain("Ravi");
  expect(claim.note).toContain("Linsen");
  expect(claim.choices?.[0][1]).toBe("take " + rows.find(row => row.name === "Linsen")!.key);
  for (const action of ["owner", "pantry", "all", "free", "mine"] as const) {
    const result = toolIntent(p, ctx, { kind: "groceries", input: { action,
      items: action === "owner" || action === "pantry" ? items : [] } }, "Wie sieht es mit Kaffee aus?");
    expect(result.cmd).toBeUndefined();
    expect(result.note).toContain(action === "pantry" ? "Kaffee" : action === "mine" || action === "free" ? "Linsen" : "Ravi");
  }
  expect(p).toEqual(snapshot);
});

it("opens the whole pantry without a product or a shopping mutation", () => {
  const plan = emptyPlan();
  plan.pantry.push({ ...item("Kiwi"), id: "kiwi" });
  const result = toolIntent(plan, ctx, { kind: "groceries", input: { action: "stock", items: [] } }, "What's in the cupboard?");
  expect(result).toEqual({ view: "stock" });
  expect(toolIntent(plan, ctx, { kind: "groceries", input: { action: "list", items: [] } }, "Einkauf?")).toEqual({ view: "shopping" });
});

it("distinguishes an absent list item from unknown pantry stock outside the catalog", () => {
  const plan = emptyPlan();
  const lookup = (action: "owner" | "pantry", text: string) => toolIntent(plan, ctx,
    { kind:"groceries", input:{action,items:[item("Bergtee")]} }, text);
  expect(lookup("owner", "Und Bergtee?").note).toContain("nicht auf eurer Einkaufsliste");
  expect(lookup("pantry", "Haben wir Bergtee?").note).toContain("weiß ich gerade nicht");
  expect(() => lookup("owner", "Und Saft?")).toThrow();
  expect(plan).toEqual(emptyPlan());
});

it("compares live shopping and pantry names without claiming stock is sufficient", () => {
  const plan = emptyPlan();
  const compare = () => toolIntent(plan,ctx,{kind:"groceries",input:{action:"compare",items:[]}},"Vergleich?");
  expect(compare().note).toContain("Keine gleichen");
  plan.manual.push({...item("Kaffee"),id:"cart"});
  plan.pantry.push({...item("Kaffee"),id:"coffee"});
  expect(compare().note).toContain("Kaffee");
  expect(compare().cmd).toBeUndefined();
  plan.pantry[0].expires = "2020-01-01";
  expect(compare().note).toContain("Keine gleichen");
});
