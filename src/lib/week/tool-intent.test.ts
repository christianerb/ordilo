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
