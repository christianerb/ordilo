import { it, expect } from "vitest";
import { command, apply, type Context } from "./actions";
import { emptyPlan } from "./model";
import { parseFood } from "./food";
import { shopping } from "./shopping";

const today = "2026-04-06";
const ctx: Context = { id: "operation", actor: "actor", today, start: today, events: [], members: [] };

it("accepts only actor-free inputs and won't clear a changed quantity", () => {
  const p = emptyPlan(),
    milk = parseFood("1 l Milch");
  const c = command.parse({ type: "add", items: [milk] });
  expect(command.safeParse({ ...c, by: "someone else" }).success).toBe(false);
  apply(p, c, ctx);
  expect(p.manual[0].by).toBe(ctx.actor);
  expect(() => apply(p, { type: "buy", items: [parseFood("2 l Milch")] }, ctx)).toThrow();
  expect(p.receipts).toHaveLength(0);
  apply(p, { type: "buy", items: [milk] }, ctx);
  expect(p.manual).toHaveLength(0);
  apply(
    p,
    {
      type: "receipt",
      value: { store: "Markt", lines: [{ ...milk, cents: 120 }], day: today },
      replace: [ctx.id],
    },
    { ...ctx, id: "bon" },
  );
  expect(p.receipts).toHaveLength(1);
  expect(p.receipts[0].lines[0].cents).toBe(120);
  expect(shopping(p, today, today).list).toHaveLength(0);
});
it("changes portions and removes the leftover reservation if plans change", () => {
  const p = emptyPlan();
  apply(p, command.parse({ type: "put", day: today, slot: "Abend", id: "stew", people: 3, extra: 4 }), ctx);
  const change = (people: number) =>
    apply(p, { type: "day", value: { day: "2026-04-07", people, minutes: 20 } }, ctx);
  change(6);
  expect(p.meals[0].extra).toBe(6);
  change(0);
  expect(p.meals[0].extra).toBe(0);
  expect(p.meals).toHaveLength(1);
});
