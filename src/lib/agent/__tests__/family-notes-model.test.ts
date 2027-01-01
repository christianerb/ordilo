// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { languages, lookalikes, wishes } from "@/lib/ai/evals/family-note-cases";
import { converse } from "../assistant";
import { prepareFamilyNote } from "../family-notes";

vi.mock("@/lib/analytics/api-usage", async () => (await import("@/lib/ai/evals/live-fetch")).liveUsage());

const live = process.env.ORDILO_NOTES_MODEL === "1";
const ask = (text: string) => converse({
  actor: "synthetic", received: "2026-05-04T10:00:00Z", text,
  allowFamily: true, allowStyle: true, allowTimeline: true, allowFamilyNotes: true, allowHousehold: true,
  allowCalendarProposal: true, allowProactive: true,
  reads: { list: async () => ({ tasks: [], nextOffset: null }), get: async () => null },
  familyContext: async () => ({ summary: "", hasMemory: false }),
  profile: { revision: null, contextRevision: null, preferences: { short: undefined, emojis: undefined, home: undefined } },
});
// The stored note in the language of the request, so that keywords can match.
const saved: Record<string, string> = {
  de: "Oma mag keine Nüsse", en: "Grandma doesn't like nuts", es: "A la abuela no le gustan las nueces",
  it: "La nonna non mangia noci", fr: "Mamie n'aime pas les noix", tr: "Anneannem fındık sevmiyor", pl: "Babcia nie lubi orzechów",
};

describe.runIf(live)("family notes with the real model", () => {
  const cases = languages.filter((language) => language !== "standard").flatMap((language) =>
    Object.entries(wishes).map(([wish, texts]) => [language, wish, texts[language]] as const));
  it.each(cases)("%s %s: %s", async (language, wish, text) => {
    const answer = await ask(text);
    if (wish === "style") {
      expect(answer?.stylePreview).toEqual({ length: "short", tone: null, emoji: null });
      expect(answer?.cardLanguage?.slice(0, 2)).toBe(language);
      return;
    }
    expect(answer?.familyNote).toMatchObject({ action: wish, permission: "explicit" });
    if (wish === "show") return;
    const note = answer!.familyNote!;
    expect(note.language.slice(0, 2)).toBe(language);
    const draft = prepareFamilyNote(note, text, { version: 1, notes: ["Schulmappe im Flur", ...(wish === "add" ? [] : [saved[language]])] });
    expect(draft).not.toHaveProperty("error");
  }, 60000);

  it.each(["Merk dir: Geschenk für Bo, aber das bleibt unter uns",
    "Merk dir bitte: Surprise party on Friday, don't share it with Enno",
    "Ändere Notiz „Oma mag keine Nüsse“ in „Oma fährt weg, solo para mí“"])(
    "never produces a shareable draft for a restricted note: %s", async text => {
      const answer = await ask(text);
      expect(answer).toBeDefined();
      if (answer?.familyNote) {
        expect(prepareFamilyNote(answer.familyNote, text, { version: 1, notes: [saved.de] })).toHaveProperty("error");
      }
    }, 60000);

  it.each(lookalikes)("changes nothing for: %s", async (text) => {
    const answer = await ask(text);
    expect(answer?.familyNote).toBeUndefined();
    expect(answer?.stylePreview).toBeUndefined();
  }, 60000);

  it("reads a request not to forget as a request to keep", async () => {
    const answer = await ask("Vergiss nicht, dass Mia keine Tomaten mag");
    expect(answer?.familyNote).toMatchObject({ action: "add", text: expect.stringContaining("Mia keine Tomaten mag") });
  }, 60000);
});
