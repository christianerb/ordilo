import {it,expect,vi} from "vitest";
import {editMemory,memoryCommand,memorySchema,type Memory} from "../memory";
import {publicProfile} from "../conversation";
import {socialDepth,socialReply,voice} from "../voice";
import {savedText} from "../task-copy";
import {dailyBriefing} from "../briefing";
import {fixtureTask} from "@/lib/ai/evals/agent-dialog";

const received="2026-03-19T13:00:00Z";
const set=(text:string,state:Memory={version:1,notes:[]})=>
  memorySchema.parse(editMemory(state,memoryCommand(text)!).next);
it("carries explicit style across chat, tasks and day plans without sharing notes",async()=>{
  const direct=set("Antworte mir direkt",{version:1,notes:["privat"],emojis:false});
  const profile=publicProfile(direct);
  expect(JSON.stringify(profile)).not.toContain("privat");
  expect(voice(received,profile)).toContain("gleich zum Ergebnis");
  expect(voice(received,profile,{answer:"privat"})).not.toContain("privat");
  expect(voice(received,profile,{answer:"privat"})).toContain("Fortsetzung");
  expect(socialReply("hello",direct)).toBe("Was steht an?");
  const task=fixtureTask(1,"Brot holen");
  expect(savedText(task,received,direct)).toContain("Eingetragen");
  const warm=set("Antwortstil locker",direct);
  expect(savedText(task,received,warm)).toContain("Hab ich dir");
  expect(warm.emojis).toBe(false);
  const plan=await dailyBriefing("2026-03-19",{list:vi.fn().mockResolvedValue({tasks:[task],nextOffset:null}),get:vi.fn()},
    [],undefined,true,new Date(received),direct);
  expect(plan.text).toContain("Plan für den");
  expect(plan.text).toContain(task.title);
  expect(set("Antwortstil Standard",warm).tone).toBeUndefined();
});
it("responds to another greeting without restarting the conversation",()=>{
  for (const turn of ["hello","thanks","overwhelmed"] as const)
  {
    let depth=0;
    const replies=Array.from({length:10},()=>{
      depth=socialDepth(turn,{turn,depth});
      return socialReply(turn,{},depth);
    });
    expect(new Set(replies.slice(0,5)).size).toBe(5);
    expect(replies.every((answer,i)=>answer!==replies[i-1])).toBe(true);
    if (turn==="overwhelmed") expect(replies.join(" ")).not.toMatch(/Plan meinen Tag|sag einfach/i);
  }
  expect(memoryCommand("Antworte direkt und schick mir die Datei")).toBeUndefined();
});
