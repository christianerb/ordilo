import { reportedFact } from "@/lib/ai/evals/location-baseline";
import { expect, it } from "vitest";
it("distinguishes statements from questions before dispatching a memory lookup", () => {
  expect(reportedFact("Die Regenjacken hängen im Schuppen.")).toBe(true);
  expect(reportedFact("Ayla geht freitags um 14 Uhr zum Fechten.")).toBe(true);
  expect(reportedFact("Die Regenjacken hängen im Schuppen?")).toBe(false);
  expect(reportedFact("Ayla geht freitags um 14 Uhr zum Fechten?")).toBe(false);
});
