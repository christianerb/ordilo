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
it("flags collisions at the proposed time with specific routine, task, and calendar titles",()=>{
  expect(planningHint(slot,["Paket abholen um 11 Uhr"],["Schwimmen 11:00"],[],{},now)).toBeUndefined();
  expect(planningHint(slot,["Paket um 15 Uhr und 16 Uhr"],[],[],{},now)).toBeUndefined();
  const routineHint=planningHint(slot,["Paket abholen um 15 Uhr"],["Mia: Schwimmen 15:00"],[],{},now);
  expect(routineHint).toContain("15:00");
  expect(routineHint).toContain("Routine „Mia: Schwimmen 15:00“");
  const taskHint=planningHint(slot,["Paket abholen um 15 Uhr"],[],[],{},now);
  expect(taskHint).toContain("Aufgabe „Paket abholen um 15 Uhr“");
  expect(planningHint(slot,["Paket abholen um 15 Uhr"],[],[],{},new Date("2027-01-08T14:00:00Z"))).toBeUndefined();
});
it("respects calendar boundaries, names titled calendar events, and checks local midnight",()=>{
  const event={kind:"calendar" as const,day:slot.day,start:"14:00",end:"15:00"};
  expect(planningHint(slot,[],[],[event],{},now)).toBeUndefined();
  expect(planningHint(slot,[],[],[{...event,end:"15:30"}],{},now)).toContain("ein Termin im Kalender");
  expect(planningHint(slot,[],[],[{...event,end:"15:30",title:"Kinderarzt"}],{},now)).toContain("„Kinderarzt“ (14:00–15:30 Uhr) im Kalender");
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

it("passes only the strongest collision category to translated reminders", () => {
  const event={kind:"calendar" as const,day:slot.day,start:"14:00",end:"15:30",title:"Privat"};
  const collision=["Fahrt um 15 Uhr"];
  const name=(key:string)=>key;
  expect(planningHint(slot,collision,collision,[event],{},now,name)).toBe("calendarConflict");
  expect(planningHint(slot,collision,collision,[],{},now,name)).toBe("routineConflict");
  expect(planningHint(slot,collision,[],[],{},now,name)).toBe("taskConflict");
  expect(planningHint(slot,[],[],[],{},now,name)).toBeUndefined();
});
