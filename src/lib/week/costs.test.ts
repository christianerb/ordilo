// @vitest-environment node
import { it, expect, vi } from "vitest";
import { randomUUID, randomBytes } from "node:crypto";
import { emptyPlan } from "./model";
import { credit, spending } from "./costs";
import { parseFood } from "./food";
import { receive, reversePurchase } from "./shopping";
import { converse } from "./conversation";
import { weekView } from "./view";

it("books partial credits on the refund date, keeps stock, and never over-refunds", () => {
  const p = emptyPlan();
  const date = "2026-03-31",
    today = "2026-04-01";
  receive(
    p,
    { id: "r", store: "Markt", day: date, lines: [{ ...parseFood("2 l Milch"), cents: 450 }] },
    today,
  );
  const ctx = { id: randomUUID(), today, actor: randomUUID(), start: today, events: [], members: [] };
  const first = converse(p, ctx, "Einkäufe", false)!;
  const prior = { ...first.card, revision: null, legacy: null, choices: [] };
  const result = converse(p, ctx, "Einkauf 1 Erstattung 2,50 €", false, prior)!;
  expect(result.text).toContain("2,50");
  const next = result.plan;
  expect(spending(next, (d) => d === today)).toMatchObject({ credits: 250, net: -250, gross: 0 });
  expect(spending(next, (d) => d === date).net).toBe(450);
  expect(next.pantry).toEqual(p.pantry);
  expect(() => credit(next, "r", 201, today, "second")).toThrow(/höchstens/);
  expect(() => reversePurchase(next, "r")).toThrow(/Gutschrift/);
  expect(() => converse(p, ctx, "Einkauf 1 Erstattung 2,50 €", false)).toThrow(/Einkäufe/);
  vi.stubEnv("FAMILY_MEMORY_KEY", randomBytes(32).toString("hex"));
  try {
    const w = weekView({ revision: null, legacy: null, plan: next, duplicate: false }, { ...ctx, start: "2026-03-30" });
    expect(w.spentWeek).toBe(200);
    expect(w.spentMonth).toBe(-250);
    expect(w.receipts[0].credits).toEqual([{ day: today, cents: 250 }]);
  } finally {
    vi.unstubAllEnvs();
  }
});
it("separates missing prices from free items", () => {
  const p = emptyPlan(),
    today = "2026-03-23";
  receive(
    p,
    { id: "x", day: today, store: "Markt", lines: [parseFood("Brot"), { ...parseFood("Reis"), cents: 0 }] },
    today,
  );
  expect(spending(p, () => true)).toMatchObject({ unknown: 1, gross: 0 });
  expect(() => credit(p, "x", 1, today, "cash")).toThrow(/Preis/);
});
