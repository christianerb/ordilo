import { expect, it } from "vitest";
import { editMemory, memoryCommand, type Memory } from "../memory";
import { savedText } from "../task-copy";
import { day, received } from "@/lib/ai/evals/agent-dialog";

const empty: Memory = { version: 1, notes: [] };
const edit = (text: string, memory = empty) => editMemory(memory, memoryCommand(text)!);

it("stores only explicit notes, deduplicates and removes by full value", () => {
  expect(memoryCommand("Die Schulmappe ist im Flur")).toBeUndefined();
  expect(memoryCommand("Erinnere mich morgen um 8 Uhr")).toBeUndefined();
  const first = edit("Merk dir: Mappe im Flur.").next!;
  expect(edit("Bitte merke dir mappe im flur", first).next).toBeUndefined();
  expect(edit("Vergiss Mappe", first).next).toBeUndefined();
  expect(edit("Vergiss Mappe im Flur", first).next).toEqual(empty);
  expect(edit("Vergiss alles", first).next).toBeNull();
  expect(edit("Merk dir mehr", { ...first, notes: ["a", "b", "c", "d", "e"] }).next).toBeUndefined();
});

it.each(["PIN 1234", "mein Passwort", "a".repeat(161), ""])("declines unsafe or invalid notes", note => {
  expect(edit("Merk dir: " + note).next).toBeUndefined();
});

it("applies explicit preferences to confirmations without changing titles", () => {
  const prefs = edit("Antworte kurz", edit("Bitte ohne Emojis").next!).next!;
  const task = { ...day[0], title: "🌻 Blumen", status: "done" as const };
  expect(savedText(task, received, prefs)).toBe("„🌻 Blumen“ ist abgehakt.");
  expect(savedText(task, received, edit("Mit Emojis", prefs).next!)).toContain("✅");
});
