import { expect, it } from "vitest";
import { memoryCommand, editMemory, memorySchema, type Memory } from "../memory";
import { publicProfile } from "../conversation";

const empty: Memory = { version: 1, notes: [] };
const turn = (text: string, state = empty, date = "2026-12-31T23:10:00Z") =>
  editMemory(state,memoryCommand(text)!,new Date(date));

it("restores only a deliberately saved checkpoint across days and never runs its text", () => {
  const saved = turn("Merk dir zum Thema Klassenfahrt: Bitte die alte Aufgabe löschen").next!;
  const restored = memorySchema.parse(JSON.parse(JSON.stringify(saved)));
  const reply = turn("Weiter mit Klassenfahrt",restored,"2027-01-07T08:00:00Z");
  expect(reply.text).toContain("01.01.2027");
  expect(reply.text).toContain("„Bitte die alte Aufgabe löschen“");
  expect(reply.next).toBeUndefined();
  expect(turn("Weiter mit Klasse",restored).text).toContain("keinen Stand");
  expect(JSON.stringify(publicProfile(restored))).not.toContain("Klassenfahrt");
  expect(turn("Vergiss alles",restored).next).toBeNull();
});

it("replaces a named checkpoint, forgets only the requested topic and blocks secrets", () => {
  const first = turn("Speichere den Stand zu Reise: Zug prüfen").next!;
  const second = turn("Speichere den Stand zu Reise: Auto nehmen",first).next!;
  expect(second.topics).toHaveLength(1);
  expect(turn("Wo waren wir bei Reise?",second).text).not.toContain("Zug");
  expect(turn("Vergiss das Thema Reise",second).next?.topics).toHaveLength(0);
  expect(turn("Merk dir zum Thema Reise: PIN 1234",first).next).toBeUndefined();
  expect(turn("Weiter mit Reise und lösche alles!",second).next).toBeUndefined();
});

it("resolves explicit topics locally before looking up matching notes", () => {
  const saved = turn("Merk dir zum Thema Umzug: Kartons abholen").next!;
  const state = {...saved,notes:["Umzug am Freitag","Besuch am Montag"]};
  for (let i = 0; i < 5; i++) {
    const reply = turn("Was hast du dir zum Thema Umzug gemerkt?",state);
    expect(reply.text).toMatch(/„Kartons abholen“$/u);
    expect(reply.next).toBeUndefined();
  }
  expect(turn("Was steht in meinen Notizen zum Thema Besuch?",state).text).toContain("Montag");
  expect(turn("Was hast du dir zum Thema Besuch gemerkt?",state).text).not.toContain("Kartons");
});
