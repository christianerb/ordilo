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
  expect(send("Vergiss alles", other).next).toBeNull();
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
