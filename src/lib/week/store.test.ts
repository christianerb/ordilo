import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sealFamilyMemory } from "@/lib/family-memory/store";
import { emptyPlan, weekDays } from "./model";
import { decode, encode } from "./store";
import { parseFood, quantity, keyFor } from "./food";
const key = "a".repeat(64);
beforeEach(() => {
  vi.stubEnv("FAMILY_MEMORY_KEY", key);
});
afterEach(() => {
  vi.unstubAllEnvs();
});
it("imports a prior list once, preserving unusual free text", () => {
  const legacy = sealFamilyMemory(key, "f", {
    version: 1,
    notes: [],
    shopping: ["1,5 l Milch", "Eier", "0 g Zucker"],
  });
  const snap = decode("f", { legacy, revision: null, sealed: null });
  expect(snap.plan.manual.map(quantity)).toEqual(["1,5 l Milch", "1 Eier", "1 0 g Zucker"]);
  snap.plan.manual = [];
  expect(decode("f", { legacy, revision: "r", sealed: encode("f", snap.plan) }).plan.manual).toEqual([]);
});
it("never falls back to empty on corruption, lost configuration or family mismatch", () => {
  const plan = emptyPlan();
  plan.settings.exclude = ["Sesam"];
  const row = { revision: "r", sealed: encode("a", plan) };
  expect(row.sealed).not.toContain("Sesam");
  expect(decode("a", row).plan).toEqual(plan);
  expect(() => decode("b", row)).toThrow();
  expect(() => decode("a", { ...row, sealed: null })).toThrow();
  vi.stubEnv("FAMILY_MEMORY_KEY", "broken");
  expect(() => decode("a", row)).toThrow();
});
it("normalizes weights, liquids and common plurals without combining incompatible purchases", () => {
  expect(parseFood("1,2kg Tomaten")).toEqual({ name: "Tomaten", amount: 1200, unit: "g" });
  expect(keyFor(parseFood("2 Tomaten"))).toBe(keyFor(parseFood("Tomate")));
  expect(keyFor(parseFood("2 Tomaten"))).not.toBe(keyFor(parseFood("2 g Tomate")));
  expect(keyFor(parseFood("1 l Milch"))).not.toBe(keyFor(parseFood("1 l Hafermilch")));
  expect(weekDays("2026-01-01")[0]).toBe("2025-12-29");
});
