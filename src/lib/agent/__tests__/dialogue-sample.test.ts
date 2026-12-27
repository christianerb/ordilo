// @vitest-environment node
import { expect, it } from "vitest";
import { dialogueSample } from "@/lib/ai/evals/dialogue-sample";
import { range } from "@/lib/ai/evals/dialogue-range";
import { scripts } from "@/lib/ai/evals/dialogue-scripts";

it("keeps the existing default order, profile and full scripts", () => {
  const all = dialogueSample("continuity", 512);
  expect(new Set(all.map(item => item.id)).size).toBe(512);
  expect(all.slice(0, 32).map(item => item.language)).toEqual(scripts.map(item => item.language));
  expect(all.slice(32, 64).every(item => item.language !== item.after)).toBe(true);
  for (const [i, item] of dialogueSample("range", 32).entries()) {
    expect(item).toMatchObject({ ...range[i], home: all[i].home });
  }
});

it("selects complete cases in the requested order without changing their households", () => {
  const [first, second] = dialogueSample("continuity", 2, "en-1-switch, de-0-normal");
  expect(first).toMatchObject({ language: "en", after: "fr", home: { shape: 1 } });
  expect(first.questions[2]).toBe(scripts[3].change);
  expect(second).toEqual(dialogueSample("continuity", 1)[0]);
  expect(dialogueSample("range", 2, "zh-Hans,es").map(item => item.id)).toEqual(["zh-Hans", "es"]);
});

it.each(["", "de, de", "de,xx", "sv", "ja,es,ar", "de-1-switch,fr"])(
  "rejects invalid selections before a paid run (%s)", pick => {
    expect(() => dialogueSample("range", 2, pick)).toThrow();
  },
);
