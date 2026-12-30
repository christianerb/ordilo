import { expect, it, vi } from "vitest";
import { calendarEntriesByDay, calendarEventsForDay, calendarSlotsForDay, matchingDays, occupied, overlapNotice } from "../availability";

const event = { title: "Kinderarzt", starts_on: "2027-10-04", ends_on: "2027-10-04", recurrence: "weekly",
  recurrence_until: null, recurrence_exceptions: ["2027-10-11"] };

it("covers recurrences, exceptions and multi-day overlaps without revealing titles in occupied", () => {
  expect(occupied([event, { ...event, recurrence: "none", starts_on: "2027-10-14", ends_on: "2027-10-15" }],
    "2027-10-11", "2027-10-22")).toEqual(["2027-10-14", "2027-10-15", "2027-10-18"]);
});

it("never reports a free calendar from incomplete data", () => {
  expect(() => occupied(Array(501).fill(event), "2027-10-11", "2027-10-22")).toThrow();
  expect(() => occupied([], "2027-01-01", "2027-10-22")).toThrow();
});

it("warns with event title before overlapping a recurring event and falls back when untitled", () => {
  const row = { ...event, id: "00000000-0000-4000-8000-000000000001", all_day: false, starts_time: "15:00:00", ends_time: "16:00:00" };
  const slot = { day: "2027-10-18", start: "15:30", end: "16:30" };
  const warning = overlapNotice([row], slot);
  expect(warning).toContain("„Kinderarzt“ (15:00–16:00 Uhr)");
  expect(overlapNotice([{ ...row, title: null }], slot)).toContain("schon ein Termin");
  expect(overlapNotice([{ ...row, all_day: true, starts_time: null, ends_time: null }], slot)).toContain("ganztägig „Kinderarzt“");
  expect(overlapNotice([row], { ...slot, id: row.id })).toBe("");
  expect(overlapNotice([row], { ...slot, day: "2027-10-11" })).toBe("");
  expect(overlapNotice([row], { ...slot, start: "16:00" })).toBe("");
  expect(overlapNotice([row], { ...slot, start: "14:00", end: "15:00" })).toBe("");
});

it("projects day entries and intervals on actual recurrence days and expands weekly entries", () => {
  const row = { ...event, id: "00000000-0000-4000-8000-000000000001", all_day: false, starts_time: "15:00:00", ends_time: "16:00:00" };
  const day = "2027-10-18";
  expect(calendarEventsForDay([row], day)).toEqual({
    dates: [day],
    events: [{ kind: "calendar", day, start: "15:00", end: "16:00", title: "Kinderarzt" }],
    entries: [{ title: "Kinderarzt", start: "15:00", end: "16:00", allDay: false }],
  });
  expect(calendarEventsForDay([row], "2027-10-11")).toEqual({ dates: [], events: [], entries: [] });
  expect(calendarEventsForDay([{ ...row, all_day: true }], day)).toEqual({
    dates: [day],
    events: [],
    entries: [{ title: "Kinderarzt", allDay: true }],
  });
  expect(calendarEntriesByDay([row], "2027-10-11", "2027-10-19")).toEqual({
    "2027-10-18": [{ title: "Kinderarzt", start: "15:00", end: "16:00", allDay: false }],
  });
});

it("reports both all-day presence and sorted busy intervals on mixed days without revealing titles", () => {
  const day = "2027-10-18";
  const allDay = { ...event, id: "00000000-0000-4000-8000-000000000002", all_day: true, starts_time: null, ends_time: null };
  const afternoon = { ...event, id: "00000000-0000-4000-8000-000000000001", all_day: false, starts_time: "15:00:00", ends_time: "16:00:00" };
  const morning = { ...event, id: "00000000-0000-4000-8000-000000000003", all_day: false, starts_time: "09:30:00", ends_time: "10:15:00" };
  const slots = calendarSlotsForDay([afternoon, allDay, morning], day);
  expect(slots).toEqual({
    hasAllDay: true,
    busyIntervals: [{ start: "09:30", end: "10:15" }, { start: "15:00", end: "16:00" }],
  });
  expect(JSON.stringify(slots)).not.toContain("Kinderarzt");
});

it("returns only matching calendar dates including recurrence exceptions and rejects invented subjects", async () => {
  const row = {title:"Konzert privat",starts_on:"2026-03-03",ends_on:"2026-03-03",recurrence:"weekly",
    recurrence_until:null,recurrence_exceptions:["2026-03-10"]};
  const chain = {select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),lte:vi.fn().mockReturnThis(),
    or:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValue({data:[row,{...row,title:"Andere",recurrence_exceptions:[]}]})};
  const client = {from:()=>chain} as unknown as Parameters<typeof matchingDays>[0];
  const ask = (term:string)=>matchingDays(client,"family","Wann ist das Konzert?",term,"2026-03-01","2026-03-17");
  await expect(ask("Andere")).rejects.toMatchObject({field:"term"});
  await expect(matchingDays(client,"family","Concert ce mois-ci ?", "Concert","2026-03-01","2026-05-01"))
    .rejects.toMatchObject({ field:"period" });
  expect(chain.select).not.toHaveBeenCalled();
  const typo = (term:string)=>matchingDays(client,"family","¿Cuándo es el Konzerx?",term,"2026-03-01","2026-03-17");
  await expect(typo("Konzert")).rejects.toMatchObject({field:"term"});
  await expect(typo("Konzer")).resolves.toEqual(["2026-03-03","2026-03-17"]);
  expect(await ask("konzert")).toEqual(["2026-03-03","2026-03-17"]);
  expect(chain.eq).toHaveBeenCalledWith("family_id","family");
  const repeat = (term: string) => matchingDays(client, "family", "Im März?", term,
    "2026-03-01", "2026-03-17", "Konzert");
  await expect(repeat("konzert")).resolves.toEqual(["2026-03-03", "2026-03-17"]);
  await expect(repeat("Andere")).rejects.toThrow();
  await expect(repeat("Konz")).rejects.toThrow();
});
