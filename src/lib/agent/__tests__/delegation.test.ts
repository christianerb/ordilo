// @vitest-environment node
import { expect, it } from "vitest";
import { caseCheckIn } from "../cases";
import { editMemory, memoryCommand, mergeMemory, splitMemory, type Memory } from "../memory";

const start: Memory = { version: 1, notes: ["Familieninfo"] };
const send = (text: string, memory = start) => {
  const cmd = memoryCommand(text);
  if (!cmd) throw new Error("Unrecognized assignment");
  return editMemory(memory, cmd, new Date("2026-03-28T23:30:00Z"));
};

it("keeps a delegated trip private across sessions and tracks progress by name", () => {
  const result = send("Übernimm für mich den Sommerurlaub in Südtirol.");
  expect(result.text).toContain("nichts verschickt oder gebucht");
  const { personal, shared } = splitMemory(result.next!);
  expect(JSON.stringify(shared)).not.toContain("Südtirol");
  const book = mergeMemory(personal, shared);
  expect(book.cases?.entries[0].steps).toHaveLength(6);
  expect(book.cases?.entries[0].review).toBe("2026-04-05");
  expect(caseCheckIn(book, "2026-04-05")).not.toContain("Südtirol");
  const done = send("Bei Südtirol ist Schritt 1 fertig.", book);
  expect(done.next?.cases?.entries[0].steps?.[0].done).toBe("2026-03-29");
  expect(send("Wie weit bist du mit dem Sommerurlaub?", done.next!).text).toContain("Als Nächstes: Einreisebestimmungen");
  expect(send("Übernimm für mich den Sommerurlaub in Südtirol.", done.next!).next).toBeUndefined();
});

it("asks about an ambiguous assignment and never marks the wrong plan", () => {
  const first = send("Kümmere dich bitte um das Probetraining beim SSV").next!;
  const second = send("Plane für mich das Probetraining beim SV").next!;
  expect(first.cases?.entries[0].steps?.[0].title).toContain("Trainingsort");
  const both = send("Plane für mich das Probetraining beim SV", first).next!;
  const result = send("Bei Probetraining ist Schritt 1 erledigt", both);
  expect(result.next).toBeUndefined();
  expect(result.text).toContain("Welchen");
  expect(second.cases?.entries).toHaveLength(1);
});

it("captures a pending reply while leaving passing comments and hypothetical questions alone", () => {
  const waiting = send("Ich warte noch auf die Erstattung der Krankenkasse.");
  expect(waiting.next?.cases?.entries[0].review).toBe("2026-04-05");
  expect(waiting.next?.cases?.entries[0].steps).toBeUndefined();
  expect(send("Vorgang 1 nachfragen aus", waiting.next!).next?.cases?.entries[0].review).toBeUndefined();
  expect(memoryCommand("Ich warte auf den Zug")).toBeUndefined();
  expect(memoryCommand("Ich warte auf die Erstattung?")).toBeUndefined();
  expect(send("Übernimm das für mich").next).toBeUndefined();
  expect(send("Übernimm für mich das Passwort 1234").next).toBeUndefined();
});

it("does not guess between two templates", () => {
  const result = send("Übernimm bitte Urlaub und Umzug");
  expect(result.next?.cases?.entries[0].steps).toEqual([]);
  expect(result.text).toContain("Ergänze Schritte");
});
