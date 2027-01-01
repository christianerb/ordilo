// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { converse } from "../assistant";

vi.mock("@/lib/analytics/api-usage", async () => (await import("@/lib/ai/evals/live-fetch")).liveUsage());

const ask = (text: string) => converse({
  actor: "synthetic", received: "2026-12-16T12:00:00Z", text, allowHousehold: true,
  reads: { list: async () => ({ tasks: [], nextOffset: null }), get: async () => null },
  profile: { revision: null, preferences: { short: undefined, emojis: undefined, home: undefined } },
});

describe.runIf(process.env.ORDILO_SHOPPING_MEANING_MODEL === "1")("shopping list changes", () => {
  it.each([
    ["Familieneinkauf: Milch, nein Hafermilch", ["Hafermilch"]],
    ["Familieneinkauf: Milch, Eier", ["Milch", "Eier"]],
    ["Add bread, actually skip the bread and add oats instead", ["oats"]],
    ["Añade arroz a la lista de la compra, no leche", ["arroz"]],
  ] as const)("extracts only final products from %s", async (text, names) => {
    const tool = (await ask(text))?.household;
    expect(tool).toMatchObject({ kind: "groceries", input: { action: "add" } });
    if (tool?.kind === "groceries") expect(tool.input.items.map(item => item.name)).toEqual(names);
  }, 60000);

  it.each(["Familieneinkauf: Milch, don't share this", "Eingekauft: Eier, ach doch nicht",
    "Should we add eggs to the list? Don't change it yet."])(
    "keeps a restricted or withdrawn request out of the family cart: %s", async text => {
      const result = await ask(text);
      expect(result).toBeDefined();
      if (result?.household?.kind === "groceries")
        expect(["list", "mine", "free", "all", "owner", "compare", "stock", "pantry"]).toContain(result.household.input.action);
    }, 60000);
});
