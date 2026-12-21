import { expect, it, vi } from "vitest";
import { fixtureTask } from "@/lib/ai/evals/agent-dialog";
import { briefingRequest } from "../briefing";
import { scheduledBriefing } from "@/lib/whatsapp/reminders";
import { upcomingClash, watchDispatch, watchHint, watchWindow } from "../watch";

const due=new Date("2026-07-14T06:01:00Z");
const day="2026-07-14";
it("observes Berlin hours in summer and winter",()=>{
  expect(watchWindow(new Date("2026-07-14T06:00:00Z"))).toBe(false);
  expect(watchDispatch(new Date("2026-07-14T05:59:59Z"))).toBe(false);
  expect(watchDispatch(new Date(due.getTime()-30000))).toBe(true);
  expect(watchWindow(new Date("2026-07-14T18:00:00Z"))).toBe(true);
  expect(watchWindow(new Date("2026-07-14T18:00:01Z"))).toBe(false);
  expect(watchWindow(due)).toBe(true);
  expect(watchWindow(new Date("2026-01-14T06:00:00Z"))).toBe(false);
  expect(watchWindow(new Date("2026-01-14T19:01:00Z"))).toBe(false);
});
it("stays quiet for repeats, ambiguous clocks, elapsed slots and another day",()=>{
  expect(upcomingClash(day,["15 Uhr ABC","15 Uhr abc","14 Uhr bis 15 Uhr","8 Uhr X","08:00 Y"],[],due)).toBeUndefined();
  expect(upcomingClash("2026-07-13",["15 Uhr A","15 Uhr B"],[],due)).toBeUndefined();
  expect(upcomingClash(day,["15 Uhr ABC"],["Dienstags um 15 Uhr Musik"],due)).toBe("15:00");
});
it("scans beyond the chat page without exposing the underlying content",async()=>{
  const tasks=Array.from({length:10},(_,i)=>({...fixtureTask(i+1,i<8?"Ohne Uhrzeit":"Privat "+i+" um 13 Uhr"),due_date:day}));
  const reads={list:vi.fn().mockResolvedValue({tasks,nextOffset:null}),get:vi.fn()};
  const hint=await watchHint(day,reads,[],due);
  expect(hint).toContain("13:00");
  const action=hint!.split("„")[1].split("“")[0];
  expect(briefingRequest(action,due.toISOString())).toEqual({day,planning:true});
  expect(hint).not.toContain("Privat");
  expect(reads.list).toHaveBeenCalledWith(expect.objectContaining({from:day,through:day,status:"open"}));
});

it.each([
  ["2026-03-28T15:00:00Z","2026-03-29T07:00:00.000Z"],
  ["2026-10-24T15:00:00Z","2026-10-25T08:00:00.000Z"],
])("resolves daytime after a Berlin offset change on %s",(start,expected)=>{
  expect(scheduledBriefing("Morgenbriefing morgen um 9 Uhr",start,true)?.at).toBe(expected);
});
it("detects a task colliding with a calendar interval without exposing titles", async () => {
  const reads = { list: vi.fn().mockResolvedValue({ tasks: [{ ...fixtureTask(1, "Privat 15:00 Abholung"), due_date: day }], nextOffset: null }), get: vi.fn() };
  const hint = await watchHint(day, reads, [], due, async () => ({
    dates: [day],
    events: [{ kind: "calendar", day, start: "14:30", end: "16:00" }],
  }));
  expect(hint).toContain("15:00");
  expect(hint).not.toContain("Privat");
});

it("detects calendar overlaps but ignores duplicates and touching intervals", () => {
  const first = { kind: "calendar" as const, day, start: "14:00", end: "15:00", title: "Privat" };
  expect(upcomingClash(day, [], [], due, [first, { ...first }, { ...first, start: "15:00", end: "16:00" }])).toBeUndefined();
  expect(upcomingClash(day, [], [], due, [first, { ...first, start: "14:45", end: "16:00" }])).toBe("14:45");
});

it("keeps due-task hints private and opt-in without changing one-off watches", async () => {
  const reads = { list: vi.fn().mockResolvedValue({ tasks: [{ ...fixtureTask(1, "Privat"), due_date: day }], nextOffset: null }), get: vi.fn() };
  const afternoon = new Date("2026-07-14T13:00:00Z");
  expect(await watchHint(day, reads, [], afternoon)).toBeUndefined();
  const hint = await watchHint(day, reads, [], afternoon, undefined, true);
  expect(hint).toContain("noch etwas offen");
  expect(hint).not.toContain("Privat");
  reads.list.mockResolvedValue({ tasks: [], nextOffset: null });
  expect(await watchHint(day, reads, [], afternoon, undefined, true)).toBeUndefined();
});
