import { expect, it } from "vitest";
import { fixtureTask } from "@/lib/ai/evals/agent-dialog";
import { collision, followUp, handoff, preparation, weeklyPattern } from "../coordination";

it("prepares for tomorrow once and skips cancelled or ambiguous plans", () => {
  expect(preparation(["Bo hat Schwimmen", "Schwimmkurs"])).toMatch(/Morgen.*Schwimmbrille/);
  expect(preparation(["Fechten", "Fechten fällt aus"])).toBe("");
  expect(preparation(["Kein Turnen", "Schwimmen?", "Arzt"])).toBe("");
});

it("names an overlapping appointment and routine and excludes adjacent appointments", () => {
  const entries = [{title:"Zahnarzt", allDay:false, start:"15:30", end:"16:30"}];
  expect(collision("16:00", ["Tilda 16 Uhr Fechten"], entries)).toMatch(/Fechten.*Zahnarzt/);
  expect(collision("16:30", ["16:30 Abholen"], entries)).toBe("");
  expect(collision("16:00", ["Tilda 16 Uhr Fechten fällt aus"], entries)).toBe("");
});

it("only follows up open tasks due yesterday and handles unavailable reads", async () => {
  const yesterday = "2026-12-17";
  const tasks = [fixtureTask(1,"Morgen","2026-12-19"), {...fixtureTask(2,"Fertig"),status:"done"}, fixtureTask(3,"Geburtstag organisieren")];
  const reads = {list: async () => ({tasks, nextOffset:null}), get: async () => null};
  expect(await followUp(yesterday, reads)).toContain("Geburtstag");
  expect(await followUp("2026-12-18", reads)).toBe("");
  expect(await followUp(yesterday, {...reads, list: async () => { throw Error(); }})).toBe("");
});

it("identifies the assigned person without assuming a completed handoff", () => {
  const tasks = [{id:"1", title:"Bo abholen"}];
  expect(handoff(tasks, new Map([["2","Jan"]]))).toBe("");
  expect(handoff(tasks, new Map([["1","Jan"]]))).toMatch(/Bo abholen.*Jan eingetragen.*\?/);
});

it("asks once on a third matching weekday and skips exceptions or known routines", () => {
  const item = [{title:"Bo Turnen", start:"15:30", allDay:false}];
  expect(weeklyPattern([item,item,item,[]],"Dienstag",[])).toContain("Merk dir: dienstags um 15:30 Uhr Bo Turnen");
  expect(weeklyPattern([item,item,item,item],"Dienstag",[])).toBe("");
  expect(weeklyPattern([item,[],item,[]],"Dienstag",[])).toBe("");
  expect(weeklyPattern([item,item,item,[]],"Dienstag",["Bo Turnen dienstags"])).toBe("");
});

it("exercises ten independent years and checks 5000 messages and all storage targets", async () => {
  const {profiles,stressYear} = await import("@/lib/ai/evals/family-stress");
  expect(profiles).toHaveLength(10);
  const years = profiles.map((_,i)=>stressYear(i));
  for (const year of years) {
    expect(year.reduce((d,s)=>d+s.elapsed,0)).toBe(365);
    const rows = year.flatMap(s=>s.rows);
    expect(rows).toHaveLength(500);
    expect(rows.filter(p=>p.stored)).toHaveLength(192);
    for(const {stored,turn} of rows) for(const term of stored ?? []) expect(turn[0]).toContain(term);
  }
  expect(new Set(years.map(y=>y[0].rows[0].stored?.[1])).size).toBe(10);
});

it("turns a confirmed suggestion into a usable weekly note", async () => {
  const {memoryCommand,editMemory}=await import("../memory");
  const {routinesForDay}=await import("../briefing");
  const entries = [{title:"Bo Turnen", start:"15:30", allDay:false}];
  const prompt = weeklyPattern([entries,entries,entries,[]],"Dienstag",[]);
  const command = memoryCommand(prompt.split("„").at(-1)!.split("“")[0]);
  expect(command?.kind).toBe("add");
  const next=editMemory({version:1,notes:[]},command!).next!;
  expect(routinesForDay(next.notes,"2026-12-22")).toEqual(["dienstags um 15:30 Uhr Bo Turnen"]);
  expect(routinesForDay(next.notes,"2026-12-23")).toEqual([]);
  expect(weeklyPattern([entries,entries,entries,[]],"Dienstag",next.notes)).toBe("");
});

it("keeps briefing references separate from calendar details and handoffs", async () => {
  const {dailyBriefing}=await import("../briefing");
  const day="2026-12-17";
  const task=fixtureTask(1,"Bo abholen um 16 Uhr");
  const reads={list:async()=>({tasks:[task],nextOffset:null}),get:async()=>null};
  const result=await dailyBriefing(day,reads,[],async()=>({
    dates:[day],entries:[{title:"Zahnarzt",start:"15:30",end:"16:30",allDay:false}],
    events:[{kind:"calendar",day,start:"15:30",end:"16:30",title:"Zahnarzt"}],
  }),false,new Date("2026-12-17T06:00:00Z"),{},{
    coordinate:true,resolveTaskAssignees:async()=>new Map([[task.id,"Jan"]]),
  });
  expect(result.text).toMatch(/stehen gleichzeitig .*Bo abholen.*Zahnarzt/);
  expect(result.text).toContain("Jan eingetragen");
  expect(JSON.stringify(result.refs)).not.toMatch(/Zahnarzt|Jan/);
});

it("checks a year of briefing scenarios for each family, including calendar outages", async () => {
  const {profiles}=await import("@/lib/ai/evals/family-stress");
  const {dailyBriefing}=await import("../briefing");
  for (const [i,[,daughter,son,owner]] of profiles.entries()) {
    for(let month=0;month<12;month++) {
      const day=new Date(Date.UTC(2026,month,16)).toISOString().slice(0,10);
      const yesterday=day.slice(0,8)+"15";
      const task=fixtureTask(i+1,son+" um 16 Uhr abholen",day);
      const late=fixtureTask(i+11,"Fest für "+daughter+" planen",yesterday);
      const reads={list:async ({from}:{from?:string|null})=>({tasks:from===day?[task]:[late],nextOffset:null}),get:async()=>null};
      const calendar=async()=>{
        if (month===4) throw Error("offline");
        const entry={title:daughter+" Fechten",start:"15:30",end:"16:30"};
        return {dates:[day],entries:[{...entry,allDay:false}],events:[{kind:"calendar" as const,day,...entry}]};
      };
      const result=await dailyBriefing(day,reads,[],calendar,false,new Date(day+"T06:00:00Z"),{},{
        coordinate:true,resolveTaskAssignees:async()=>new Map([[task.id,owner]]),
      });
      expect(result.text).toContain(owner+" eingetragen");
      expect(result.text.includes("gleichzeitig")).toBe(month!==4);
      expect(result.text).toContain(month===4 ? "nicht lesen" : daughter+" Fechten");
      expect(await followUp(yesterday,reads)).toContain(late.title);
      expect(result.refs?.visible).toEqual([task]);
    }
  }
});
