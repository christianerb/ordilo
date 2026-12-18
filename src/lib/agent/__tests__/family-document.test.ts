import { expect, it } from "vitest";
import { containsTerms, familyDocument } from "../family-document";

it("requires every grounded term as a complete word, independent of case and Unicode composition", () => {
  expect(containsTerms("¿Dónde es la reunión del colegio?".normalize("NFD"),["REUNIÓN","colegio"])).toBe(true);
  expect(containsTerms("Wandertag",["Tag"])).toBe(false);
  expect(containsTerms("Algebra",["Algebra","Reise"])).toBe(false);
  expect(containsTerms("Anything",[])).toBe(false);
  expect(familyDocument.safeParse({ anchor: null, steps: ["children"], terms: ["*"] }).success).toBe(false);
});
