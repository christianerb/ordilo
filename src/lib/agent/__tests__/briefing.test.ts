import { expect, it, vi } from "vitest";
import { birthdaysOnDay, briefingDay, briefingRequest, dailyBriefing, routinesForDay, weeklyBriefing, weeklyBriefingRequest } from "../briefing";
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
  const result = await dailyBriefing(date, { list, get: vi.fn() }, items, async () => [date], false, new Date("2026-12-17T10:00:00Z"), {}, {
    resolveTaskAssignees: async () => new Map([[fixtureTask(1, "15:00 Paket abholen").id, "Anna"]]),
  });
  expect(result.text).toContain("1. 15:00 Paket abholen · Anna");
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
it("recognizes natural German day phrasings including übermorgen and rejects compound requests", () => {
  const now = "2026-12-16T12:00:00Z";
  expect(briefingDay("Wie sieht mein Tag aus?", now)).toBe("2026-12-16");
  expect(briefingDay("Wie sieht unser Tag morgen aus?", now)).toBe("2026-12-17");
  expect(briefingDay("Was ist morgen los?", now)).toBe("2026-12-17");
  expect(briefingDay("Was steht übermorgen an?", now)).toBe("2026-12-18");
  expect(briefingDay("Überblick übermorgen", now)).toBe("2026-12-18");
  expect(briefingRequest("Plan meinen Tag für übermorgen", now)).toEqual({ day: "2026-12-18", planning: true });
  expect(briefingDay("Überblick", now)).toBeUndefined();
  expect(briefingDay("Wie sieht mein Tag aus? Trag mir Brot ein.", now)).toBeUndefined();
});

it("includes family birthdays and active learned plans in daily briefings", async () => {
  const day = "2026-12-17";
  const birthdays = birthdaysOnDay([
    { name: "Mia", birthdate: "2019-12-17" },
    { name: "Oma Gerda", birthdate: "1890-12-17" },
    { name: "Leo", birthdate: "2021-05-03" },
  ], day);
  expect(birthdays).toEqual([{ name: "Mia", age: 7 }, { name: "Oma Gerda" }]);
  const list = vi.fn().mockResolvedValue({ tasks: [], nextOffset: null });
  const result = await dailyBriefing(day, { list, get: vi.fn() }, [], async () => [], false,
    new Date("2026-12-17T08:00:00Z"), {}, {
      birthdays,
      plans: [{ person: "Kai", statement: "Wir nehmen die Fähre um 14 Uhr." }],
    });
  expect(result.text).toContain("Geburtstage\n• Mia wird 7!\n• Oma Gerda hat Geburtstag.");
  expect(result.text).toContain("Eure gemerkten Pläne\n• Kai · Wir nehmen die Fähre um 14 Uhr.");
});

it("parses and renders a 7-day family weekly overview with numbered task refs", async () => {
  // 2026-12-16 is a Wednesday; next Monday is 2026-12-21.
  const now = "2026-12-16T12:00:00Z";
  expect(weeklyBriefingRequest("Wochenüberblick", now)).toEqual({ startDay: "2026-12-16", endDay: "2026-12-22", nextWeek: false });
  expect(weeklyBriefingRequest("Was steht diese Woche an?", now)).toEqual({ startDay: "2026-12-16", endDay: "2026-12-22", nextWeek: false });
  expect(weeklyBriefingRequest("Was steht nächste Woche an?", now)).toEqual({ startDay: "2026-12-21", endDay: "2026-12-27", nextWeek: true });
  expect(weeklyBriefingRequest("Wie sieht die nächste Woche aus?", now)).toEqual({ startDay: "2026-12-21", endDay: "2026-12-27", nextWeek: true });
  expect(weeklyBriefingRequest("Zeig mir die Woche", now)).toEqual({ startDay: "2026-12-16", endDay: "2026-12-22", nextWeek: false });
  expect(weeklyBriefingRequest("nächste Woche", now)).toBeUndefined();

  const tasks = [
    { ...fixtureTask(1, "Brot kaufen"), due_date: "2026-12-16" },
    { ...fixtureTask(2, "Geschenk verpacken"), due_date: "2026-12-18" },
  ];
  const list = vi.fn().mockResolvedValue({ tasks, nextOffset: null });
  const week = await weeklyBriefing(
    "2026-12-16",
    "2026-12-22",
    { list, get: vi.fn() },
    { "2026-12-17": ["Mia: Donnerstags 16 Uhr Schwimmen"] },
    async () => ["2026-12-18"],
    {
      birthdaysByDay: { "2026-12-18": [{ name: "Mia", age: 7 }] },
      plans: [{ person: "Kai", statement: "Sonntag fahren wir zu Oma." }],
    },
  );
  expect(week.text).toContain("Dein Wochenüberblick (16.12. – 22.12.)");
  expect(week.text).toContain("Mi, 16.12.\n1. Brot kaufen");
  expect(week.text).toContain("Do, 17.12.\n• Mia: Donnerstags 16 Uhr Schwimmen");
  expect(week.text).toContain("Fr, 18.12.\n• Geburtstag: Mia wird 7!\n2. Geschenk verpacken\n• Termin im Familienkalender");
  expect(week.text).toContain("Eure gemerkten Pläne\n• Kai · Sonntag fahren wir zu Oma.");
  expect(week.refs?.visible.map(t => t.title)).toEqual(["Brot kaufen", "Geschenk verpacken"]);
});

it("renders real calendar event titles in daily and weekly briefings when entries are supplied", async () => {
  const day = "2026-12-17";
  const list = vi.fn().mockResolvedValue({ tasks: [], nextOffset: null });
  const daily = await dailyBriefing(day, { list, get: vi.fn() }, [], async () => ({
    dates: [day],
    events: [{ kind: "calendar", day, start: "14:30", end: "15:30", title: "Kinderarzt" }],
    entries: [
      { title: "Oma zu Besuch", allDay: true },
      { title: "Kinderarzt", start: "14:30", end: "15:30", allDay: false },
    ],
  }), false, new Date("2026-12-17T08:00:00Z"));
  expect(daily.text).toContain("Im Familienkalender\n• Ganztägig · Oma zu Besuch\n• 14:30–15:30 Uhr · Kinderarzt");

  const week = await weeklyBriefing("2026-12-16", "2026-12-22", { list, get: vi.fn() }, {}, async () => ({
    "2026-12-17": [{ title: "Kinderarzt", start: "14:30", end: "15:30", allDay: false }],
    "2026-12-19": [{ title: "Familienausflug", allDay: true }],
  }));
  expect(week.text).toContain("Do, 17.12.\n• 14:30–15:30 Uhr · Kinderarzt");
  expect(week.text).toContain("Sa, 19.12.\n• Ganztägig · Familienausflug");
});
