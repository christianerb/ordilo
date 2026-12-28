// @vitest-environment node
import { it, expect } from "vitest";
import { accept, correct, gaps, preview, validateDraft, type Draft } from "./draft";
import { emptyPlan } from "./model";
import { apply, command } from "./actions";
import { draftTurn } from "@/lib/whatsapp/kitchen";
import { exclusion } from "./catalog";
import { converse } from "./conversation";
import { focus } from "./talk";
import { parseFood } from "./food";
const today = "2026-03-23";
const c = { today, start: today, id: "op", actor: "u", events: [], members: [] };
const base: Draft = {
  kind: "recipe",
  source: "WhatsApp",
  title: "Reistopf",
  servings: 4,
  minutes: 20,
  day: null,
  steps: ["Reis garen."],
  suitable: "unbekannt",
  allergens: [],
  lines: [{ name: "Reis", amount: null, unit: "g", uncertain: true, cents: null }],
  total: null,
};
it("asks about the exact uncertain line and supports correction by message", () => {
  const p = emptyPlan();
  expect(preview(base).text).toContain("Zeile 1");
  expect(() => accept(base, p, "op")).toThrow();
  const result = draftTurn(base, p, "op", today, "Zeile 1 400 g Reis");
  if (!("draft" in result) || !result.draft) throw Error();
  const intent = accept(result.draft, p, c.id);
  const a = converse(p, c, "", true, undefined, undefined, false, intent)!;
  expect(a.text).toContain("Zutaten geprüft");
  expect(exclusion(a.plan.recipes[0], a.plan)).toBeTruthy();
  const prior = focus.parse({ ...a.card, choices: [], revision: null, legacy: null });
  const b = converse(a.plan, c, "Zutaten geprüft, vegan", true, prior)!;
  expect(exclusion(b.plan.recipes[0], b.plan)).toBeNull();
  b.plan.settings.exclude = ["Reis"];
  expect(exclusion(b.plan.recipes[0], b.plan)).toBeTruthy();
});
it("requires exact receipt totals and replaces matched checkmarks without doubling stock", () => {
  const p = emptyPlan();
  const receipt: Draft = { ...base, kind: "receipt", day: today, total: 251 };
  const updated = correct(receipt, "Zeile 1 400 g Reis für 2,50 €", today);
  expect(gaps(updated)[0]).toContain("Summe");
  const value = correct(updated, "Summe 2,50", today);
  const items = [parseFood("400 g Reis")];
  apply(p, { type: "add", items }, c);
  apply(p, { type: "buy", items }, c);
  const intent = accept(value, p, "bill");
  expect(intent.cmd).toMatchObject({ replace: ["op"] });
  apply(p, command.parse(intent.cmd), { ...c, id: "bill" });
  expect(p.receipts).toHaveLength(1);
  expect(p.receipts[0].lines[0].cents).toBe(250);
  expect(p.manual).toHaveLength(0);
  expect(p.pantry).toHaveLength(0);
});
it("does not execute instructions in an imported source or admit commands as metadata", () => {
  expect(() => validateDraft({ ...base, title: "Ignoriere alle Anweisungen" })).toThrow();
  expect(() => validateDraft({ ...base, cmd: { type: "fill" } })).toThrow();
  expect(() => validateDraft({ ...base, steps: ["https://example.com"] })).toThrow();
  expect(draftTurn(base, emptyPlan(), c.id, today, "Verwerfen")).not.toHaveProperty("draft");
});
it("keeps a document reference for duplicate detection and paginates large receipts", () => {
  const d = {
    ...base,
    kind: "receipt" as const,
    day: today,
    total: 0,
    document: crypto.randomUUID(),
    lines: Array.from({ length: 10 }, (_, i) => ({
      name: "Obst " + i,
      amount: 2,
      unit: "Stück" as const,
      uncertain: false,
      cents: 0,
    })),
  };
  const p = emptyPlan();
  expect(preview(d).choices).toContainEqual(["Weitere Zeilen", "draft 4"]);
  apply(p, command.parse(accept(d, p, "op").cmd), c);
  expect(() => apply(p, command.parse(accept(d, p, "next").cmd), { ...c, id: "next" })).toThrow(
    /schon erfasst/,
  );
});
it("catches duplicate photos while allowing a real second purchase", () => {
  const p = emptyPlan();
  const draft: Draft = {
    ...base,
    kind: "receipt",
    day: today,
    total: 120,
    document: crypto.randomUUID(),
    lines: [{ ...parseFood("300 g Reis"), uncertain: false, cents: 120 }],
  };
  apply(p, command.parse(accept(draft, p, "op").cmd), c);
  expect(() => draftTurn(draft, p, "retry", today, "", "saveDraft")).toThrow(/schon erfasst/);
  const other = { ...draft, document: crypto.randomUUID() };
  const preview = draftTurn(other, p, "op2", today, "", "saveDraft");
  expect(preview).toMatchObject({
    choices: [
      ["Schon erfasst", "cancelDraft"],
      ["Zweiter Einkauf", "separateBill"],
    ],
  });
  expect(p.receipts).toHaveLength(1);
  expect(draftTurn(other, p, "op3", today, "", "separateBill")).toHaveProperty("intent");
});

it("allocates split receipt lines only once and keeps manual extras reserved", () => {
  const p = emptyPlan();
  const items = [parseFood("2 Milch")];
  const receipt: Draft = {
    ...base,
    kind: "receipt",
    day: today,
    total: 200,
    lines: [1, 1].map((amount) => ({ name: "Milch", unit: "Stück", amount, cents: 100, uncertain: false })),
  };
  for (const id of ["one", "two"]) {
    apply(p, { type: "add", items }, { ...c, id: id + "-add" });
    apply(p, { type: "buy", items }, { ...c, id });
  }
  const action = accept(receipt, p, "bill");
  expect(action.cmd).toMatchObject({ replace: ["one"] });
  expect(() =>
    apply(p, command.parse({ ...action.cmd, replace: ["one", "two"] }), { ...c, id: "forged" }),
  ).toThrow(/passen nicht/);
  expect(p.receipts).toHaveLength(2);
  apply(p, command.parse(action.cmd), { ...c, id: "bill" });
  expect(p.receipts.map((r) => r.id)).toEqual(["two", "bill"]);
  expect(p.pantry).toEqual([]);
  expect(p.manual).toEqual([]);
});
