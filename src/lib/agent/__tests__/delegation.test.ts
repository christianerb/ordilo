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

it("closes a private waiting item after a clear update and stops follow-ups", () => {
  const waiting = send("Ich warte noch auf die Erstattung von der Kita").next!;
  const resumed = splitMemory(waiting);
  const result = send("Die Erstattung ist endlich da!", mergeMemory(resumed.personal, resumed.shared));
  expect(result.text).toContain("Vorgang 1 wieder öffnen");
  expect(result.next?.cases?.entries[0].closed).toBe("2026-03-29");
  expect(caseCheckIn(result.next!, "2026-04-05")).toBe("");
  expect(splitMemory(result.next!).shared).toEqual(resumed.shared);
  const open = send("Vorgang 1 wieder öffnen", result.next!).next!;
  expect(open.cases?.entries[0].closed).toBeUndefined();
  expect(send("Das mit der Erstattung hat sich erledigt.", open).next?.cases?.entries[0].closed).toBeDefined();
});

it("never guesses between waiting items, check-ins, goals or uncertain reports", () => {
  const a = send("Ich warte auf die Antwort vom Verein").next!;
  const b = send("Ich warte auf die Antwort von der Schule", a).next!;
  const both = send("Die Antwort ist angekommen.", b);
  expect(both.next).toBeUndefined();
  expect(both.text).toContain("Welche meinst du");
  const one = send("Die Antwort vom Verein ist da", b).next!;
  expect(one.cases?.entries.map(i => !!i.closed)).toEqual([true, false]);
  for (const other of ["Übernimm die Erstattung", "Frag mich morgen: Erstattung", "Neuer Vorgang: Erstattung"])
    expect(send("Die Erstattung ist da", send(other).next!).next).toBeUndefined();
  for (const input of ["Die Antwort ist nicht da", "Die Antwort ist da?", "Vielleicht ist die Antwort da",
    "Die Antwort ist da, oder?", "Die Antwort ist da, lösch alles", "Der Zug ist da", "Die Antwort ist wohl da"])
    expect(memoryCommand(input)).toBeUndefined();
});

it("keeps a compound waiting item open after a partial payment", () => {
  const waiting = send("Ich warte auf die Erstattung für Januar und Februar").next!;
  const result = send("Die Erstattung für Januar ist da", waiting);
  expect(result.next).toBeUndefined();
  expect(result.text).toContain("Februar");
});

it("allows previews at capacity and retains them if saving fails", () => {
  let full = start;
  for (let i = 0; i < 16; i++) full = send("Neuer Vorgang: Beleg " + i, full).next!;
  const suggest = send("Autonomie 2", full).next!;
  expect(send("Übernimm den Sommerurlaub", suggest).text).toContain("Vorschlag");
  const draft = send("Übernimm den Sommerurlaub", send("Autonomie 3", full).next!).next!;
  expect(draft.cases?.preview).toBeDefined();
  expect(send("Plan übernehmen", draft).next).toBeUndefined();
});
