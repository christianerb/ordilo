import { expect, it, vi } from "vitest";
import { briefingDay, dailyBriefing, routinesForDay } from "../briefing";
import { fixtureTask } from "@/lib/ai/evals/agent-dialog";

it("resolves relative days across Berlin midnight", () => {
  const now = "2026-12-16T23:10:00Z";
  expect(briefingDay("Was steht heute an?", now)).toBe("2026-12-17");
  expect(briefingDay("Abendbriefing", now)).toBe("2026-12-18");
  expect(briefingDay("Was steht heute an? Trag mir Brot ein.", now)).toBeUndefined();
});

it("limits local routines to the right weekday and flags matching clocks", async () => {
  const date = "2026-12-17";
  const items = routinesForDay(["Donnerstags um 15 Uhr Schwimmen", "Jeden Donnerstag 14:30 Musik",
    "Freitags um 14 Uhr Lesen", "Unsere private Notiz"], date);
  expect(items).toEqual(["Donnerstags um 15 Uhr Schwimmen", "Jeden Donnerstag 14:30 Musik"]);
  const list = vi.fn().mockResolvedValue({ tasks: [fixtureTask(1, "15:00 Paket abholen"), fixtureTask(2, "14:30 Post")], nextOffset: null });
  const result = await dailyBriefing(date, { list, get: vi.fn() }, items, async () => [date], false, new Date("2026-12-17T10:00:00Z"));
  expect(list).toHaveBeenCalledWith(expect.objectContaining({ from: date, through: date, status: "open" }));
  expect(result.text).toContain("14:30 Uhr und um 15:00 Uhr stehen mehrere Dinge");
  expect(result.text).toContain("mindestens ein Termin");
  expect(JSON.stringify(result.refs)).not.toContain("Schwimmen");
});

it("never claims a free day on failed reads", async () => {
  const reads = { list: vi.fn().mockRejectedValue(Error()), get: vi.fn() };
  const result = await dailyBriefing("2026-12-17", reads, [], async () => { throw Error(); });
  expect(result.text).toContain("nicht prüfen");
  expect(result.text).toContain("nicht lesen");
  expect(result.refs).toBeUndefined();
});

it("plans in time order and preserves numbered task references", async () => {
  const date = "2026-12-17";
  expect(briefingDay("Mach mir einen Plan für morgen", "2026-12-16T15:00:00Z")).toBe(date);
  const list = vi.fn().mockResolvedValue({ tasks: [fixtureTask(1,"Paket holen"),fixtureTask(2,"15 Uhr Hanna abholen"),
    fixtureTask(3,"09 Uhr Zahnarzt")], nextOffset: null });
  const result = await dailyBriefing(date,{ list, get: vi.fn() },[],undefined,true);
  expect(result.text).toContain("1. 09 Uhr Zahnarzt");
  expect(result.text).toContain("Bei Aufgabe 3");
  expect(result.refs?.visible[0].title).toBe("09 Uhr Zahnarzt");
  expect(result.text).toContain("noch nichts geändert");
});

it("detects overlaps inside a family appointment without exposing its contents", async () => {
  const day = "2026-12-17";
  const list = vi.fn().mockResolvedValue({ tasks: [fixtureTask(1,"15 Uhr Abholung"),fixtureTask(2,"16 Uhr Heimweg")], nextOffset: null });
  const result = await dailyBriefing(day, { list, get: vi.fn() }, [], async () => ({
    dates: [day], events: [{ kind: "calendar", day, start: "14:30", end: "16:00" }],
  }), false, new Date("2026-12-17T10:00:00Z"));
  expect(result.text).toContain("Um 15:00 Uhr stehen mehrere Dinge");
  expect(result.text).not.toContain("14:30");
  expect(JSON.stringify(result.refs)).not.toContain("14:30");
});

it.each([
  ["2026-07-07T10:00Z", "14:00"],
  ["2026-07-07T12:15Z", "16:00"],
  ["2026-07-07T15:00Z", null],
  ["2026-07-07T22:01Z", null],
] as const)("prioritizes only actionable conflicts at %s", async (instant, expected) => {
  const reads = { list: vi.fn().mockResolvedValue({ tasks: [], nextOffset: null }), get: vi.fn() };
  const result = await dailyBriefing("2026-07-07", reads,
    ["14:00 A", "14:00 B", "16:00 C", "16:00 D"], undefined, false, new Date(instant));
  const hints = result.text.split("\n").filter(line => line.includes("gleichzeitig"));
  if (expected) {
    expect(hints).toHaveLength(1);
    expect(hints[0]).toContain(expected);
    if (expected === "16:00") expect(hints[0]).not.toContain("14:00");
  } else expect(hints).toEqual([]);
});
