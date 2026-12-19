import {it,expect} from "vitest";
import {pointTime,futureSlot,planningHint} from "../initiative";
import {editMemory,memoryCommand,type Memory} from "../memory";

const slot={day:"2027-01-08",at:"15:00"};
const now=new Date("2027-01-08T10:00:00Z");
const base:Memory={version:1,notes:[]};
it("opts in separately and keeps existing notes when turned off",()=>{
  const enabled=editMemory(base,memoryCommand("Mitdenken an")!).next!;
  expect(enabled.initiative).toBe(true);
  expect(editMemory({...enabled,notes:["A"]},memoryCommand("Mitdenken aus")!).next)
    .toMatchObject({initiative:false,notes:["A"]});
  expect(memoryCommand("Mitdenken an und schick mir einen Termin")).toBeUndefined();
});
it("only flags a collision at the proposed time and hides all underlying titles",()=>{
  expect(planningHint(slot,["Intern um 11 Uhr"],["Privat 11:00"],[],{},now)).toBeUndefined();
  expect(planningHint(slot,["Intern um 15 Uhr und 16 Uhr"],[],[],{},now)).toBeUndefined();
  const hint=planningHint(slot,["Intern um 15 Uhr"],["Privat 15:00"],[],{},now);
  expect(hint).toContain("15:00");
  expect(hint).not.toMatch(/Privat|Intern/);
  expect(planningHint(slot,["Intern um 15 Uhr"],[],[],{},new Date("2027-01-08T14:00:00Z"))).toBeUndefined();
});
it("respects calendar boundaries and local midnight",()=>{
  const event={kind:"calendar" as const,day:slot.day,start:"14:00",end:"15:00"};
  expect(planningHint(slot,[],[],[event],{},now)).toBeUndefined();
  expect(planningHint(slot,[],[],[{...event,end:"15:30"}],{},now)).toContain("Kalender");
  expect(futureSlot(slot,new Date("2027-01-08T23:00:00Z"))).toBe(false);
});

it.each(["14–15 Uhr","14 bis 15 Uhr","14:00–15 Uhr","14 to 15:00","14, 15 Uhr"])("rejects shared units on either side %s",range=>{
  expect(pointTime(range)).toBeUndefined();
  expect(planningHint(slot,[range],[],[],{},now)).toBeUndefined();
  expect(pointTime("Abholen um 15 Uhr")).toBe("15:00");
});

it("does not extend task consent to plan hints",()=>{
  const existing=editMemory(base,memoryCommand("Mitdenken an")!).next!;
  expect(existing.planHints).toBeUndefined();
  const active=editMemory(existing,memoryCommand("Planhinweise an")!).next!;
  expect(active.planHints).toBe(true);
  expect(editMemory(active,{kind:"show"}).text).toContain("Planhinweise aus");
  expect(editMemory(active,memoryCommand("Planhinweise aus")!).next).toMatchObject({initiative:true,planHints:false});
});
