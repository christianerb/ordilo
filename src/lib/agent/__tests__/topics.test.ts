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
  expect(turn("Vergiss alles",restored).next).toBeUndefined();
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

it("keeps explicitly appended progress separate from current answers and deletes all versions together", () => {
  const first = turn("Speichere den Stand zu Umzug: Wohnung suchen").next!;
  const second = turn("Notiere Fortschritt bei Umzug: Vertrag unterschrieben", first, "2027-03-03T11:00:00Z").next!;
  const stored = memorySchema.parse(JSON.parse(JSON.stringify(second)));
  expect(turn("Verlauf zu Umzug", stored).text).toMatch(/03\.03\.2027.*Vertrag.*\n01\.01\.2027.*Wohnung/);
  expect(turn("Was beschäftigt uns gerade?", stored).text).toContain("Vertrag");
  expect(turn("Was beschäftigt uns gerade?", stored).text).not.toContain("Wohnung");
  expect(turn("Weiter mit Umzug", stored).text).not.toContain("Wohnung");
  expect(turn("Notiere Fortschritt bei Umzug: Vertrag unterschrieben", stored).next).toBeUndefined();
  expect(turn("Notiere Fortschritt bei Umzug: PIN 1234", stored).next).toBeUndefined();
  expect(turn("Vergiss das Thema Umzug", stored).next?.topics).toHaveLength(0);
});

it("limits each timeline and preserves other topics and the meaning of corrections", () => {
  let state = turn("Notiere Fortschritt bei Kita: Warteliste").next!;
  for (let n = 1; n <= 8; n++) state = turn("Notiere Fortschritt bei Umbau: Schritt " + n, state).next!;
  const corrected = turn("Speichere den Stand zu Umbau: Korrektur", state).next!;
  const answer = turn("Verlauf zum Thema Umbau", corrected).text;
  expect(answer).toContain("Korrektur");
  expect(answer).toContain("Schritt 3");
  expect(answer).not.toMatch(/Schritt [128]|Warteliste/);
  expect(turn("Verlauf zu Kita", corrected).text).toContain("Warteliste");
});

it("compares the latest topic with the last known baseline before the requested period", () => {
  let state = turn("Notiere Fortschritt bei Urlaub: Alt").next!;
  state = turn("Notiere Fortschritt bei Umzug: Haus suchen", state).next!;
  state = turn("Notiere Fortschritt bei Umzug: Haus gefunden", state, "2027-01-03T23:01:00Z").next!;
  state = turn("Notiere Fortschritt bei Umzug: Eingezogen", state, "2027-01-04T22:00:00Z").next!;
  const at = "2027-01-10T18:00:00Z";
  for (const q of ["Was hat sich geändert?", "Was hat sich diese Woche geändert?"]) {
    const report = turn(q, state, at);
    expect(report.next).toBeUndefined();
    expect(report.text).toContain("04.01.2027");
    expect(report.text).toMatch(/Haus suchen.*\nStand .*Eingezogen/);
    expect(report.text).not.toMatch(/Haus gefunden|Urlaub/);
  }
  expect(turn("Was hat sich seit gestern geändert?", state, at).text).toContain("keine neuen Stände");
});

it("uses Berlin days across the spring clock change without inventing a baseline", () => {
  const state = turn("Notiere Fortschritt bei Kita: Start", empty, "2027-03-27T23:05:00Z").next!;
  const at = "2027-03-28T22:05:00Z";
  expect(turn("Was hat sich heute geändert?", state, at).text).not.toContain("Start");
  const reply = turn("Was hat sich bei uns seit gestern geändert?", state, at);
  expect(reply.text).toContain("Start");
  expect(reply.text).not.toContain("Vorher");
});
