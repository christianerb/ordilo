import { expect, it } from "vitest";
import { evidenceText, voice } from "../voice";

it("applies personal style and local date without inventing a location", () => {
  const prompt = voice("2026-12-31T23:30:00Z", { short: true, emojis: false });
  expect(prompt).toContain("2027-01-01");
  expect(prompt).not.toContain("Hamburg");
  expect(prompt).toContain("Keine Emojis");
  expect(prompt).toContain("zwei kurze Sätze");
});
it("puts the exact evidence first and avoids double punctuation", () => {
  expect(evidenceText({ page: 1, text: "Die Vorstellung dauert 45 Minuten." }))
    .toBe("„Die Vorstellung dauert 45 Minuten.“\nSeite 1");
  expect(evidenceText({ page: null, text: "Ohne Seite" })).not.toContain("Seite 0");
  expect(evidenceText()).toContain("keine eindeutige Antwort");
});
