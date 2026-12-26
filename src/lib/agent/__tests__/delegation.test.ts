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

it("offers four private delegation levels and never promotes a draft on a mode change", () => {
  const title = "Übernimm den Sommerurlaub";
  const paused = send("Autonomie 1").next!;
  expect(send(title,paused).next).toBeUndefined();
  expect(send("Frag mich morgen: Wie lief es?",paused).next).toBeUndefined();
  const suggestions = send("Autonomie 2",paused).next!;
  expect(send(title,suggestions).text).toContain("Einreisebestimmungen");
  expect(send(title,suggestions).next).toBeUndefined();
  const prepare = send("Autonomie 3",suggestions).next!;
  const draft = send(title,prepare).next!;
  expect(draft.cases?.entries).toHaveLength(0);
  expect(splitMemory(draft).shared).not.toHaveProperty("cases");
  expect(send("Plan zeigen",draft).text).toContain("Sommerurlaub");
  expect(send("Übernimm den Umzug",draft).next).toBeUndefined();
  expect(send("Plan verwerfen",draft).next?.cases?.preview).toBeUndefined();
  const accepted = send("Plan übernehmen", draft).next!;
  expect(accepted.cases?.autonomy).toBe(3);
  expect(accepted.cases?.entries).toHaveLength(1);
  expect(send("Plan übernehmen",accepted).next).toBeUndefined();
  const resumed = send("Autonomie 4",draft).next!;
  expect(resumed.cases?.entries).toHaveLength(0);
  expect(resumed.cases?.preview).toBeUndefined();
  expect(send(title,resumed).next?.cases?.entries).toHaveLength(1);
  const pause = send("Autonomie 1",accepted).next!;
  expect(caseCheckIn(pause,"2026-04-05")).toBe("");
  expect(send("Wie weit bist du mit dem Sommerurlaub?",pause).text).toContain("Sommerurlaub");
});

it("expires stale drafts before acceptance", () => {
  const draft = send("Ich warte auf die Erstattung",send("Autonomie 3").next!).next!;
  const result = editMemory(draft,memoryCommand("Plan übernehmen")!,new Date("2026-05-01"));
  expect(result.next?.cases?.preview).toBeUndefined();
  expect(result.next?.cases?.entries).toHaveLength(0);
});
