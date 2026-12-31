// @vitest-environment node
import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { mergeMemory, splitMemory, type Memory } from "@/lib/agent/memory";
import { sameDayNotes } from "@/lib/whatsapp/shared-evidence";
import { attributeNotes, noteDisplay } from "../note-sources";
import { serializeFamilyMemoryForClient } from "../store";

const members = ["Kim", "Robin", "Luca"].map(name => ({
  id: randomUUID(), name, linked_user_id: randomUUID(), birthdate: null,
}));
const [author, editor] = members.map(m => m.linked_user_id);
const graph = { actor: editor, members, edges: [] };
const now = new Date("2026-03-01T10:00:00.000Z");
const base: Memory = { version: 1, notes: ["Altbestand"] };
const note = "Kim holt Luca morgen vom Fußball ab.";
const added = attributeNotes(base, { ...base, notes: [...base.notes, note] }, author, now);

it("preserves authors across a split, an unrelated edit and reordering without guessing legacy authors", () => {
  const { personal, shared } = splitMemory(added);
  expect(personal).not.toHaveProperty("noteSources");
  expect(JSON.stringify(serializeFamilyMemoryForClient(shared, []))).not.toContain(author);
  const loaded = mergeMemory(personal, shared);
  const updated = attributeNotes(loaded, { ...loaded, notes: ["Neu", note, "Altbestand"] }, editor, now);
  const show = noteDisplay(updated, graph);
  expect(show("Altbestand")).toBe("Altbestand");
  expect(show(note)).toContain("Kim · 01.03.26");
  expect(show("Neu")).toContain("Robin");
  expect(noteDisplay(updated)(note)).toBe(note);
  expect(noteDisplay(updated, { ...graph, members: members.slice(1) })(note)).toBe(note);
  expect(noteDisplay(updated, { ...graph, members: [...members, members[0]] })(note)).toBe(note);
  const cleared = attributeNotes(updated, { ...updated, notes: [] }, editor, now);
  expect(cleared.noteSources).toBeUndefined();
  const replaced = attributeNotes(added, { ...added, notes: ["Korrektur"] }, editor, now, true);
  expect(noteDisplay(replaced, graph)("Korrektur")).toContain("automatisch aus dem Chat von Robin");
  expect(noteDisplay(replaced, graph)(note)).toBe(note);
});

it("quotes only dated notes about the uniquely named passenger on the original day", () => {
  expect(sameDayNotes(added, graph, "Luca", "2026-03-02").join()).toContain(note);
  expect(sameDayNotes(added, graph, "Luca", "2026-03-03")).toEqual([]);
  expect(sameDayNotes(added, graph, "Robin", "2026-03-02")).toEqual([]);
  expect(sameDayNotes({ ...base, notes: [note] }, graph, "Luca", "2026-03-02")).toEqual([]);
  expect(sameDayNotes(added, { ...graph, members: [...members, members[2]] }, "Luca", "2026-03-02")).toEqual([]);
});
