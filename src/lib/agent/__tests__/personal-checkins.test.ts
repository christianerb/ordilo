// @vitest-environment node
import { expect, it } from "vitest";
import { caseCheckIn } from "../cases";
import { editMemory, memoryCommand, mergeMemory, splitMemory, type Memory } from "../memory";

const start: Memory = { version: 1, notes: [] };
const at = new Date("2026-03-28T22:55:00Z");
const turn = (text: string, state = start, now = at) => editMemory(state, memoryCommand(text)!, now);

it("gives a neutral one-time hint on the right Berlin day and discloses the question only on demand", () => {
  const saved = turn("Frag mich morgen: Wie lief das Bewerbungsgespräch?").next!;
  expect(mergeMemory(null, splitMemory(saved).shared).cases).toBeUndefined();
  expect(turn("Fällige Vorgänge", saved).text).not.toContain("Bewerbung");
  expect(caseCheckIn(saved, "2026-03-28")).toBe("");
  expect(caseCheckIn(saved, "2026-03-29")).toContain("Rückfrage");
  expect(caseCheckIn(saved, "2026-03-29")).not.toContain("Bewerbung");
  expect(caseCheckIn(saved, "2026-04-05")).toBe("");
  expect(turn("Fällige Vorgänge", saved, new Date("2026-03-29T08:00:00Z")).text).toContain("Bewerbung");
  for (const op of ["erledigt", "löschen", "nachfragen aus"])
    expect(caseCheckIn(turn("Vorgang 1 " + op, saved).next!, "2026-03-29")).toBe("");
});

it("respects schedule limits and keeps weekly reviews explicit", () => {
  const cmd = "Frag mich in 2 Wochen, wie das Gespräch lief.";
  const saved = turn(cmd).next!;
  expect(saved.cases?.entries[0].review).toBe("2026-04-11");
  expect(turn(cmd, saved).next).toBeUndefined();
  for (const bad of ["in 366 Tagen: Wie geht es mir?", "morgen: PIN 1234", "übermorgen", "in 0 Tagen: Test"])
    expect(turn("Frag mich " + bad).next).toBeUndefined();
  const rescheduled = turn("Vorgang 1 in 2 Tagen nachfragen", saved).next!;
  expect(caseCheckIn(rescheduled, "2026-04-06")).toContain("Rückmeldung");
});
