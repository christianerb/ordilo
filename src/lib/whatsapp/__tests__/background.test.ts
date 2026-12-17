import { expect, it } from "vitest";
import { progressNotice, researchCommand, researchSteps } from "../background";

it("requires an explicit background research request or a precise control", () => {
  expect(researchCommand("Recherchiere im Hintergrund: Ausflüge in Hamburg")).toBe("start");
  expect(researchCommand("Wie weit ist die Recherche?")).toBe("status");
  expect(researchCommand("Recherche abbrechen!")).toBe("cancel");
  expect(researchCommand("Recherche abbrechen und dann buchen")).toBeUndefined();
  expect(researchCommand("Bitte nicht im Hintergrund recherchieren")).toBeUndefined();
});

it("resumes bounded independent questions without silently dropping overflow", () => {
  const text = "Recherchiere im Hintergrund: Zoo Hamburg; Fähren Hamburg";
  expect(researchSteps(text)).toEqual(["Zoo Hamburg", "Fähren Hamburg"]);
  const long = text + "; Museen; Schwimmen";
  expect(researchSteps(long)).toEqual([long]);
});

it("reports only the planned count and gives status and cancellation controls", () => {
  const notice = progressNotice("Recherchiere im Hintergrund: Zoo Hamburg; Fähren Hamburg");
  expect(notice).toContain("2 Punkte");
  expect(notice).not.toContain("Hamburg");
  expect(notice).toContain("Recherchestatus");
  expect(notice).toContain("Recherche abbrechen");
});
