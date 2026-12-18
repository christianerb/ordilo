import { expect, it, vi } from "vitest";
import { fixtureTask } from "@/lib/ai/evals/agent-dialog";
import { upcomingClash, watchHint, watchWindow } from "../watch";

const due=new Date("2026-07-14T06:00:00Z");
const day="2026-07-14";
it("observes Berlin hours in summer and winter",()=>{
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
  expect(hint).not.toContain("Privat");
  expect(reads.list).toHaveBeenCalledWith(expect.objectContaining({from:day,through:day,status:"open"}));
});
