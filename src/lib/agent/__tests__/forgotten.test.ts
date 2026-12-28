// @vitest-environment node
import { expect, it, vi } from "vitest";
import { editMemory, memoryCommand, type Memory } from "../memory";
import { taskReview } from "../forgotten";

const day = "2026-06-03";
it("shows due follow-ups first, picks the next step and omits completed or snoozed work", () => {
  const item = { id: 1, title: "Umzug", opened: day };
  const memory: Memory = { version: 1, notes: ["Andere Notiz"], cases: { last: 4, entries: [
    { ...item, steps: [{ title: "Anrufen", done: day }, { title: "Buchen" }] },
    { ...item, id: 2, review: day, title: "Kaution" },
    { ...item, id: 3, review: "2026-06-04", title: "Später" },
    { ...item, id: 4, closed: day, title: "Erledigt" },
  ] } };
  const result = editMemory(memory, memoryCommand("Was habe ich vergessen?")!, new Date(day));
  expect(result.text).toMatch(/Kaution.*Umzug → Buchen/s);
  expect(result.text).not.toMatch(/Später|Erledigt|Anrufen|Andere Notiz/);
  expect(result.next).toBeUndefined();
});

it("limits to authorized open tasks through today and distinguishes unavailable data", async () => {
  const task = { id: crypto.randomUUID(), title: "Rückruf", status: "open", due_date: day };
  const list = vi.fn().mockResolvedValueOnce({ tasks: [task, { ...task, title: "Später", due_date: "2026-06-04" },
    { ...task, title: "Archiv", status: "done" }], nextOffset: null }).mockRejectedValueOnce(Error("private"));
  const reads = { list, get: vi.fn() };
  const result = await taskReview(reads, day);
  expect(list).toHaveBeenCalledWith(expect.objectContaining({ through: day, status: "open" }));
  expect(result).toContain("03.06.2026 · Rückruf");
  expect(result).not.toMatch(/Später|Archiv/);
  expect(await taskReview(reads, day)).toContain("nicht prüfen");
});
