import { expect, it } from "vitest";
import { researchEvidence, researchSteps, supportedFigures } from "../research-plan";

it("keeps the comparison criterion for both lookups", () => {
  expect(researchSteps("Recherchiere im Hintergrund: Vergleiche Preise für Hagenbeck und Tierpark Berlin"))
    .toEqual(["Preise Hagenbeck", "Preise Tierpark Berlin"]);
  const complex = "Recherchiere im Hintergrund: Vergleiche Preise für Hamburg und Berlin und Bremen";
  expect(researchSteps(complex)).toEqual([complex]);
});

it("requires evidence and rejects invented times or partial amounts", () => {
  expect(supportedFigures("Offen", [])).toBe(false);
  expect(supportedFigures("Um 14:30", ["Ab 14:30 Uhr"])).toBe(true);
  expect(supportedFigures("Um 14:00", ["Ab 14:30 Uhr"])).toBe(false);
  expect(supportedFigures("9 Euro", ["19 Euro"])).toBe(false);
});

it("accepts prices from opened pages but never uses link IDs, budgets or unavailable pages as evidence", () => {
  const sources = researchEvidence({ untrustedSummary: "Eintritt", pages: [
    { id: 8, untrustedPage: "Kinder 12 Euro" }, { unavailable: true, untrustedPage: "9 Euro" },
  ], remainingCharacters: 123 });
  expect(sources).toEqual(["Eintritt", "Kinder 12 Euro"]);
  expect(supportedFigures("12 Euro", sources)).toBe(true);
  for (const n of [8, 9, 123]) expect(supportedFigures(n + " Euro", sources)).toBe(false);
});
