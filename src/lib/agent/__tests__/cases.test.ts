// @vitest-environment node
import { expect, it } from "vitest";
import { editMemory, memoryCommand, mergeMemory, splitMemory, type Memory } from "../memory";
import { eligibleMessage } from "@/lib/whatsapp/learning";

const start: Memory = { version: 1, notes: ["Familiensache"], privateNotes: ["mein Text"] };
function send(text: string, memory = start, at = "2026-03-28T23:30:00Z") {
  const cmd = memoryCommand(text);
  if (!cmd) throw new Error("Missing command");
  return editMemory(memory, cmd, new Date(at));
}

it("tracks private cases across days without exposing them to the family or automatic learning", () => {
  const text = "Warte auf: Erstattung";
  expect(eligibleMessage({ command: "text", messageId: "a", text, to: "49123" })).toBe(false);
  const { personal, shared } = splitMemory(send(text).next!);
  expect(shared).toEqual({ version: 1, notes: start.notes });
  expect(mergeMemory(null, shared).cases).toBeUndefined();
  const saved = mergeMemory(personal, shared);
  expect(saved.privateNotes).toEqual(start.privateNotes);
  expect(send("Worauf warte ich?", saved).text).toContain("#1 Erstattung · offen seit 29.03.2026");
  expect(send("Warte auf: erstattung", saved).next).toBeUndefined();
  const done = send("Vorgang 1 erledigt", saved, "2026-05-01T22:10:00Z").next!;
  expect(send("Offene Vorgänge", done).text).not.toContain("Erstattung");
  expect(send("Erledigte Vorgänge", done).text).toContain("02.05.2026");
  const reopened = send("Vorgang 1 wieder öffnen", done).next!;
  expect(send("Offene Vorgänge", reopened).text).toContain("Erstattung");
  const deleted = send("Vorgang 1 löschen", reopened).next!;
  expect(JSON.stringify(deleted)).not.toContain("Erstattung");
  const other = send("Neuer Vorgang: Reparatur", deleted).next!;
  expect(send("Vorgang 1 erledigt", other).next).toBeUndefined();
  expect(send("Vergiss alles", other).next).toBeUndefined();
});

it("rejects unsafe input and requires the explicit create syntax", () => {
  for (const input of ["PIN 1234", "A".repeat(121), "a\nb", "", "Passwort"]) {
    expect(send("Warte auf: " + input).next).toBeUndefined();
  }
  expect(memoryCommand("Ich warte auf den Zug")).toBeUndefined();
  expect(send("Vorgang 1 löschen und Vorgang 2 erledigt").next).toBeUndefined();
});

it("keeps all 16 entries when full", () => {
  let book = start;
  for (let i = 1; i <= 16; i++) book = send("Warte auf: Antrag " + i, book).next!;
  expect(send("Warte auf: Noch einer", book).next).toBeUndefined();
  expect(send("Meine Vorgänge", book).text).toContain("#16 Antrag 16");
});

it("snoozes by local calendar day across DST, stops and never revives a cancelled check-in", () => {
  const opened = send("Warte auf: Kaution").next!;
  expect(send("Vorgang 1 in 53 Wochen nachfragen", opened).next).toBeUndefined();
  const due = send("Vorgang 1 in 1 Tag nachfragen", opened).next!;
  expect(due.cases?.entries[0].review).toBe("2026-03-30");
  expect(send("Fällige Vorgänge", due).text).not.toContain("Kaution");
  expect(send("Fällige Vorgänge", due, "2026-03-29T22:00:00Z").text).toContain("Kaution");
  const later = send("Vorgang 1 in 2 Wochen nachfragen", due).next!;
  expect(later.cases?.entries[0].review).toBe("2026-04-12");
  expect(send("Vorgang 1 nachfragen aus", later).next?.cases?.entries[0].review).toBeUndefined();
  const closed = send("Vorgang 1 erledigt", later).next!;
  expect(send("Vorgang 1 in 2 Wochen nachfragen", closed).next).toBeUndefined();
  expect(send("Vorgang 1 wieder öffnen", closed).next?.cases?.entries[0].review).toBeUndefined();
});

it("tracks goals until explicit completion and never shares the steps", () => {
  const opened = send("Neues Ziel: Umzug").next!;
  const plan = send("Ziel 1 Schritte: Anrufen; Kartons besorgen", opened).next!;
  expect(splitMemory(plan).shared).toEqual({ version: 1, notes: start.notes });
  expect(send("Wie weit bin ich mit Ziel 1?", plan).text).toContain("Als Nächstes: Anrufen");
  const called = send("Ziel 1 Schritt 1 erledigt", plan).next!;
  expect(send("Meine Ziele", called).text).toContain("1/2");
  expect(send("Vorgang 1 erledigt", called).next).toBeUndefined();
  const ready = send("Ziel 1 Schritt 2 erledigt", called).next!;
  expect(send("Ziel 1", ready).text).toContain("Ist das Ziel erreicht?");
  const done = send("Ziel 1 erledigt", ready).next!;
  expect(send("Ziel 1 Schritt 2 wieder öffnen", done).next).toBeUndefined();
  const reopened = send("Ziel 1 wieder öffnen", done).next!;
  const changed = send("Ziel 1 Schritt 2 wieder öffnen", reopened).next!;
  expect(send("Was fehlt noch bei Ziel 1?", changed).text).toContain("Als Nächstes: Kartons");
  expect(send("Ziel 1 löschen", changed).next?.cases?.entries).toEqual([]);
});

it("rejects ambiguous or unsafe step batches as a whole and checks the record type", () => {
  const goal = send("Ziel: Urlaub").next!;
  for (const titles of ["A; a", "Anruf; PIN 1234", "A;;B", "a;".repeat(12)])
    expect(send("Ziel 1 Schritte: " + titles, goal).next).toBeUndefined();
  const waiting = send("Warte auf: Kaution").next!;
  expect(send("Ziel 1 löschen", waiting).next).toBeUndefined();
  expect(send("Ziel 1 Schritt: Test", waiting).next).toBeUndefined();
});

it.each(["Umzug", "Urlaub", "Einschulung", "Geburt", "Kitaplatz", "Kindergeburtstag"])(
  "previews and imports %s once without changing the family record", name => {
    const goal = send("Neues Ziel: " + name).next!;
    expect(send("Zielvorlagen").text).toContain(name);
    const cmd = "Ziel 1 Vorlage " + name;
    const preview = send(cmd, goal);
    expect(preview.next).toBeUndefined();
    expect(preview.text).toContain(cmd + " übernehmen");
    const planned = send(cmd + " übernehmen", goal).next!;
    const steps = planned.cases!.entries[0].steps!;
    expect(steps.length).toBeGreaterThan(3);
    for (const step of steps) expect(preview.text).toContain(step.title);
    expect(send(cmd + " übernehmen", planned).next).toBeUndefined();
    expect(splitMemory(planned).shared).toEqual({ version: 1, notes: start.notes });
  },
);

it("does not partially import or guess a template", () => {
  const goal = send("Neues Ziel: Umzug").next!;
  const full = send("Ziel 1 Vorlage Umzug übernehmen", goal).next!;
  expect(send("Ziel 1 Vorlage Urlaub übernehmen", full).next).toBeUndefined();
  expect(send("Ziel 1 Vorlage Um übernehmen", goal).next).toBeUndefined();
  expect(send("Ziel 1 Vorlage Umzug übernehmen?", goal).next).toBeUndefined();
});
