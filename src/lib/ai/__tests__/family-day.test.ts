import { describe, expect, it, vi } from "vitest";
import { dayRequest, familyDate, familyDayAnswer } from "../family-day";
import type { ToolContext } from "../tools";

const history = (...questions: string[]) => questions.map(content => ({role: "user", content}));
const today = familyDate();
const event = {
  title: "Klassenfahrt", starts_on: today, ends_on: today, starts_time: "08:00:00",
  recurrence: "none", recurrence_exceptions: [], recurrence_until: null,
};
const task = { id: "t", title: "Regenjacke einpacken", assigned_to: "m" };
const member = { id: "m", name: "Anna", linked_user_id: "u" };
const receipt = { member_id: "m", user_id: "u", task_id: "t" };

function fixture(overrides: Record<string, unknown[]> = {}, fail = "") {
  const tables: Record<string, unknown[]> = {
    calendar_events: [event], tasks: [task], family_members: [member],
    task_acceptances: [receipt], ...overrides,
  };
  const filters: unknown[][] = [];
  const from = vi.fn((table: string) => {
    const chain = {
      in: () => chain, select: () => chain, or: () => chain, lte: () => chain, limit: () => chain,
      eq: (...args: unknown[]) => { filters.push([table, ...args]); return chain; },
      then: (resolve: (value: unknown) => void) => resolve({ data: tables[table], error: table === fail }),
    };
    return chain;
  });
  const ctx: ToolContext = {
    client: {from} as unknown as ToolContext["client"], familyId: "family",
    sources: [], speakerName: null,
  };
  return { ctx, from, filters };
}

describe("family day shortcut", () => {
  it("uses the Berlin day even before UTC midnight and over DST", () => {
    expect(familyDate(0, new Date("2026-03-28T23:15:00Z"))).toBe("2026-03-29");
    expect(familyDate(1, new Date("2026-03-28T23:15:00Z"))).toBe("2026-03-30");
    expect(familyDate(2, new Date("2026-12-30T08:00:00Z"))).toBe("2027-01-01");
  });
  it("keeps the scope of successive follow-ups without stealing unrelated questions", () => {
    expect(dayRequest("Und übermorgen?", history("Welche Termine haben wir heute?", "Und morgen?")))
      .toEqual({day: "übermorgen", scope: "calendar"});
    expect(dayRequest("Und morgen?", history("Was steht heute an?", "Wie ist das Wetter?"))).toBeNull();
    expect(dayRequest("Was steht heute an und was braucht Emma?", [])).toBeNull();
    expect(dayRequest("Welche Aufgaben haben wir morgen?", [])?.scope).toBe("tasks");
  });
  it("reads only confirmed open tasks for the requested family and day", async () => {
    const {ctx, filters, from} = fixture();
    const text = await familyDayAnswer({scope:"both", day:"heute"}, ctx);
    expect(text).toContain("08:00 Uhr");
    expect(text).toContain("Anna hat übernommen");
    for (const [table] of from.mock.calls) expect(filters).toContainEqual([table, "family_id", "family"]);
    for (const filter of [["confirmed", true], ["status","open"], ["due_date",today]]) {
      expect(filters).toContainEqual(["tasks", ...filter]);
    }
  });
  it("gives the start time only on the first day of each weekly trip", async () => {
    const {ctx} = fixture({calendar_events:[{
      ...event, starts_on: familyDate(-7), ends_on: familyDate(-6), recurrence: "weekly",
    }]});
    expect(await familyDayAnswer({scope:"calendar", day:"heute"},ctx)).toContain("08:00 Uhr");
    const next = await familyDayAnswer({scope:"calendar", day:"morgen"},ctx);
    expect(next).toContain("Klassenfahrt");
    expect(next).not.toContain("08:00 Uhr");
  });
  it.each([
    ["monthly", "2026-10-30", "2026-11-01", "2026-11-30", "2026-12-01"],
    ["yearly", "2025-12-31", "2026-01-02", "2026-12-31", "2027-01-01"],
  ])("includes ongoing %s trips across boundaries unless cancelled", async (recurrence, starts_on, ends_on, start, date) => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(date + "T12:00:00Z"));
      const trip = { ...event, recurrence, starts_on, ends_on };
      const request = {scope:"calendar", day:"heute"} as const;
      const text = await familyDayAnswer(request, fixture({calendar_events:[trip]}).ctx);
      expect(text).toContain("Klassenfahrt");
      expect(text).not.toContain("08:00 Uhr");
      const cancelled = { ...trip, recurrence_exceptions: [start] };
      expect(await familyDayAnswer(request, fixture({calendar_events:[cancelled]}).ctx))
        .not.toContain("Klassenfahrt");
    } finally {
      vi.useRealTimers();
    }
  });
  it("never promotes reassignment to acceptance and skips cancelled occurrences", async () => {
    const {ctx} = fixture({calendar_events:[{...event, recurrence_exceptions:[today]}],
      task_acceptances:[{...receipt, user_id:"old"}]});
    ctx.responseMode = "voice";
    const text = await familyDayAnswer({scope:"both", day:"heute"},ctx);
    expect(text).toContain("für Anna vorgesehen");
    expect(text).not.toMatch(/Klassenfahrt|übernommen|•/);
  });
  it("keeps passwords out of spoken plan titles", async () => {
    const {ctx} = fixture({tasks:[{...task, title:"Kennwort: geheim123"}]});
    ctx.responseMode = "voice";
    const text = await familyDayAnswer({scope:"tasks",day:"heute"},ctx);
    expect(text).not.toContain("geheim123");
  });
  it("does not claim a free day on read failures or a truncated calendar", async () => {
    const request = {scope:"both",day:"heute"} as const;
    expect(await familyDayAnswer(request, fixture({}, "tasks").ctx)).toBeNull();
    expect(await familyDayAnswer(request, fixture({calendar_events:Array(501).fill(event)}).ctx)).toBeNull();
  });
});
