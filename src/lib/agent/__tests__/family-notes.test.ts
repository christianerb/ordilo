import { describe, expect, it } from "vitest";
import { languages, wishes } from "@/lib/ai/evals/family-note-cases";
import { familyNoteQuery, matchingNotes, prepareFamilyNote, type FamilyNoteQuery } from "../family-notes";
import { editMemory, markedNote, memoryCommand, type Memory } from "../memory";

const query = (patch: Partial<FamilyNoteQuery>): FamilyNoteQuery =>
  ({ action: "add", permission: "explicit", language: "en", text: null, keywords: [], style: null, ...patch });
const memory: Memory = { version: 1, notes: ["Oma mag keine Nüsse", "Oma kommt gern sonntags", "Schulmappe im Flur"] };

// The reason for this module, kept as numbers. See docs/quality/languages.md.
describe("what local patterns understand", () => {
  const kinds: Record<keyof typeof wishes, string[]> = { add: ["add"], remove: ["remove"], show: ["show"],
    replace: ["replace"], clear: ["clear"], stopLearning: ["learningOff"], style: ["length"] };
  it("covers the German standard phrase and nothing else", () => {
    const hits = Object.fromEntries(languages.map((language) => [language, Object.entries(wishes).filter(([wish, texts]) =>
      kinds[wish as keyof typeof wishes].includes(memoryCommand(texts[language])?.kind ?? "")).length]));
    expect(hits).toEqual({ standard: 7, de: 0, en: 0, es: 0, it: 0, fr: 0, tr: 0, pl: 0 });
  });
  it.each(["Vergiss nicht, dass Mia morgen Turnen hat", "Merk dir bitte nichts mehr von allein", "Vergiss es", "Merk dir das"])(
    "leaves a misleading beginning to the model: %s", (text) => {
      expect(["add", "remove"]).toContain(memoryCommand(text)?.kind);
      expect(markedNote(text)).toBe(false);
    });
  it.each(["Merk dir: Schulmappe im Flur", "Bitte merk dir bitte: Test", "Vergiss: Test", "Antworte bitte kurz. Merk dir: Test"])(
    "keeps a marked command local: %s", (text) => expect(markedNote(text)).toBe(true));
});

describe("what a wish may change", () => {
  it.each([
    ["Remember that grandma doesn't like nuts", "grandma doesn't like nuts"],
    ["Şunu aklında tut: anneannem fındık sevmiyor", "anneannem fındık sevmiyor"],
    ["おばあちゃんはナッツが嫌いです。覚えておいて", "おばあちゃんはナッツが嫌いです。"],
  ])("takes the speaker's own words: %s", (current, text) => {
    expect(prepareFamilyNote(query({ text }), current, memory)).toEqual({ change: { action: "add", text }, prior: undefined });
  });
  it.each([
    ["a summary", "Remember that grandma doesn't like nuts", "Grandma has a nut allergy"],
    ["half a word", "Merk dir Oma mag keine Erdnüsse", "Oma mag keine Erd"],
    ["a phone number", "Remember the doctor is 040 1234567", "the doctor is 040 1234567"],
    ["a password", "Merk dir das Passwort ist Hund", "das Passwort ist Hund"],
    ["an address on the web", "Remember https://example.org", "https://example.org"],
  ])("refuses %s", (_, current, text) => {
    expect(prepareFamilyNote(query({ text }), current, memory)).toEqual({ error: "unsafe" });
  });
  it("refuses an unclear wish, but never the removal of a secret", () => {
    const secret = { ...memory, notes: ["Schlüssel unter der Matte"] };
    for (const action of ["clear", "stopLearning", "remove"] as const) {
      const wish = { action, keywords: ["Schlüssel"] };
      expect(prepareFamilyNote(query({ ...wish, permission: "unclear" }), "Schlüssel", secret)).toEqual({ error: "unsafe" });
      expect(prepareFamilyNote(query({ ...wish, permission: "sensitive" }), "Schlüssel", secret)).toHaveProperty("change.action", action);
    }
    expect(prepareFamilyNote(query({ text: "Oma mag Tee", permission: "sensitive" }), "Oma mag Tee", memory)).toEqual({ error: "unsafe" });
  });
  it("explains a note that is too long instead of failing the turn", () => {
    const text = "Oma mag Tee ".repeat(20).trim();
    expect(prepareFamilyNote(familyNoteQuery.parse(query({ text })), text, memory)).toEqual({ error: "unsafe" });
  });
  it("finds one note across case endings and never guesses between two", () => {
    expect(matchingNotes(memory.notes, "Das mit Oma und den Nüssen", ["Oma", "Nüssen"])).toEqual(["Oma mag keine Nüsse"]);
    expect(prepareFamilyNote(query({ action: "remove", keywords: ["Oma"] }), "Vergiss das mit Oma", memory))
      .toEqual({ error: "ambiguous", candidates: memory.notes.slice(0, 2) });
    // A keyword the speaker never used was made up.
    expect(prepareFamilyNote(query({ action: "remove", keywords: ["Schulmappe"] }), "Forget the bag", memory))
      .toEqual({ error: "missing", candidates: memory.notes });
  });
  it("prefers a fully quoted note over a longer one with the same words", () => {
    const notes = ["Oma mag keine Nüsse und Mandeln", "Oma mag keine Nüsse"];
    expect(matchingNotes(notes, "Forget: Oma mag keine Nüsse", ["Oma", "Nüsse"])).toEqual(["Oma mag keine Nüsse"]);
  });
  it("replaces, but neither duplicates nor overfills", () => {
    const current = "Change grandma: Oma mag keine Nüsse → Oma mag keine Mandeln";
    expect(prepareFamilyNote(query({ action: "replace", text: "Oma mag keine Mandeln", keywords: ["Nüsse"] }), current, memory))
      .toEqual({ change: { action: "replace", text: "Oma mag keine Mandeln" }, prior: "Oma mag keine Nüsse" });
    expect(prepareFamilyNote(query({ text: "oma mag keine nüsse." }), "Remember oma mag keine nüsse.", memory)).toEqual({ error: "duplicate" });
    const full = { ...memory, notes: Array.from({ length: 200 }, (_, i) => "Notiz Nummer " + i) };
    expect(prepareFamilyNote(query({ text: "Oma mag Tee" }), "Remember Oma mag Tee", full)).toEqual({ error: "full" });
  });
  it("changes only the requested part of the reply style", () => {
    const style = { length: "short", emojis: null, tone: "standard" } as const;
    const draft = prepareFamilyNote(query({ action: "style", style }), "shorter and normal tone", memory);
    if (!("style" in draft)) throw Error("Missing style");
    const { next } = editMemory({ ...memory, emojis: false, tone: "warm" }, draft.style);
    expect(next).toMatchObject({ short: true, emojis: false, notes: memory.notes });
    expect(next?.tone).toBeUndefined();
    expect(prepareFamilyNote(query({ action: "style", style: { length: null, emojis: null, tone: null } }), "x", memory))
      .toEqual({ error: "unsafe" });
  });
});
