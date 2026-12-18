import { expect, it } from "vitest";
import { evidenceText, voice, socialReply, socialTurn } from "../voice";

it("applies personal style and local date without inventing a location", () => {
  const prompt = voice("2026-12-31T23:30:00Z", { short: true, emojis: false });
  expect(prompt).toContain("2027-01-01");
  expect(prompt).not.toContain("Hamburg");
  expect(prompt).toContain("Keine Emojis");
  expect(prompt).toContain("zwei kurze Sätze");
});
it("puts the exact evidence first and avoids double punctuation", () => {
  expect(evidenceText({ text: "Die Vorstellung dauert 45 Minuten." }))
    .toBe("„Die Vorstellung dauert 45 Minuten.“");
  expect(evidenceText({ text: "Ohne Seite" })).not.toContain("Seite 0");
  expect(evidenceText()).toContain("keine eindeutige Antwort");
});

it("keeps local conversation warm without claiming actions or absorbing mixed requests", () => {
  expect(socialTurn("Danke dir, Ordilo!")).toBe("thanks");
  expect(socialReply("thanks", { emojis: true })).toContain("🙌");
  expect(socialReply("thanks", { emojis: false })).toBe("Gerne!");
  expect(socialReply("hello", { short: true })).toBe("Hey! Was steht an?");
  expect(socialTurn("Ich hab gerade den Überblick verloren.")).toBe("overwhelmed");
  expect(socialTurn("Danke, aber verschieb das auf morgen")).toBeUndefined();
  expect(socialTurn("Moin, was steht heute an?")).toBeUndefined();
});
