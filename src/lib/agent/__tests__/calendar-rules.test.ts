// @vitest-environment node
import { expect, it, vi } from "vitest";
import { editMemory, memoryCommand, mergeMemory, splitMemory, type Memory } from "../memory";
import { remindersFor } from "../calendar-rules";
import { dailyBriefing } from "../briefing";

const base: Memory = { version: 1, notes: [] };
const rule = "Wenn morgen Schwimmen ist, erinnere mich an die Schwimmtasche.";
const send = (text: string, memory = base) => editMemory(memory, memoryCommand(text)!);

it("uses the exact event title, limits to the correct day and never shares the rule", () => {
  const saved = send(rule).next!;
  const { personal, shared } = splitMemory(saved);
  expect(shared).toEqual({ version: 1, notes: [] });
  const state = send("Warte auf: Kaution", mergeMemory(personal, shared)).next!;
  const rules = state.cases?.rules;
  expect(send(rule, state).next).toBeUndefined();
  expect(remindersFor(rules, ["Schwimmen"], ["Schwimmen fällt aus"])).toEqual([]);
  expect(remindersFor(rules, [], ["schwimmen", "Schwimmen"])).toEqual(["Morgen „Schwimmen“ · Denk an die Schwimmtasche."]);
  const paused = send("Regel 1 pausieren", state).next!;
  expect(remindersFor(paused.cases?.rules, [], ["Schwimmen"])).toEqual([]);
  expect(send("Meine Regeln", paused).text).toContain("pausiert");
  const active = send("Regel 1 aktivieren", paused).next!;
  expect(remindersFor(active.cases?.rules, [], ["Schwimmen"])).toHaveLength(1);
  const removed = send("Regel 1 löschen", active).next!;
  expect(removed.cases?.entries).toEqual(state.cases?.entries);
  expect(send(rule, removed).next?.cases?.rules?.entries[0].id).toBe(2);
});

it("renders matching reminders and rejects credentials", async () => {
  const rules = send("Regel: Wenn heute Turnen ist, erinnere mich an die Schuhe").next?.cases?.rules;
  const reads = { list: vi.fn().mockResolvedValue({ tasks: [], nextOffset: null }), get: vi.fn() };
  const brief = await dailyBriefing("2026-03-01", reads, [], async () => ({
    events: [], dates: ["2026-03-01"], entries: [{ title: "Turnen", allDay: true }],
  }), false, new Date("2026-03-01"), {}, { calendarReminders: titles => remindersFor(rules, titles, []) });
  expect(brief.text).toContain("Denk an die Schuhe.");
  expect(send("Regel: Wenn morgen Sport ist, erinnere mich an PIN 1234").next).toBeUndefined();
});
