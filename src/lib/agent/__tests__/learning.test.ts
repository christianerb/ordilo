import { expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { editMemory, memoryCommand, memorySchema, type Memory } from "../memory";
import { learn, type LearnedFact } from "../learning";
import type { FamilyGraph } from "../family-graph";
import { publicProfile } from "../conversation";

const id=randomUUID(), me=randomUUID();
const graph:FamilyGraph={actor:"owner",members:[
  {id:me,name:"Alex",linked_user_id:"owner",birthdate:null},
  {id,name:"Sam",linked_user_id:null,birthdate:null}
],edges:[{member_id:id,related_member_id:me,role:"Kind"}]};
const now=new Date("2026-02-01T10:00:00Z");
const base:Memory={version:1,notes:["Taschen packen"]};
const fact:LearnedFact={institution:"school",source:"text",event:"a".repeat(64),value:"Birkenschule",
  observed:now.toISOString(),validUntil:"2027-02-01T10:00:00.000Z"};
const turn=(text:string,state=base,g=graph)=>editMemory(state,memoryCommand(text)!,now,g);
const enabled=turn("Schulwissen erlauben für Sam").next!;
const saved=memorySchema.parse({...enabled,learning:learn(enabled.learning!,graph,id,fact,false,now)});

it("requires a direct grant and a unique, eligible profile",()=>{
  expect(learn(enabled.learning!,graph,id,{...fact,validUntil:"2032-01-01T00:00:00.000Z"},false,now)).toBeUndefined();
  expect(learn([],graph,id,fact,false,now)).toBeUndefined();
  for (const other of [{...graph,edges:[]},{...graph,actor:"foreign"},
    {...graph,members:[...graph.members,{...graph.members[1],id:randomUUID()}]}]){
    expect(turn("Schulwissen erlauben für Sam",base,other).next).toBeUndefined();
    expect(turn("Welche Schule besucht Sam?",saved,other).text).not.toContain(fact.value);
  }
  expect(learn(enabled.learning!,graph,me,fact,false,now)).toBeUndefined();
});

it("recalls after reload, keeps provenance private and gives explicit notes priority",()=>{
  const restored=memorySchema.parse(JSON.parse(JSON.stringify(saved)));
  expect(turn("Welche Schule besucht Sam?",restored).text).toContain(fact.value);
  expect(turn("Automatisches Lernen",restored).text).toContain("deiner Nachricht");
  expect(JSON.stringify(publicProfile(restored))).not.toContain(fact.value);
  expect(turn("Welche Schule besucht Sam?",{...saved,notes:["Sam besucht die Westschule"]}).text).toContain("Westschule");
  expect(turn("Welche Schule besucht Sam?",{...saved,notes:["Sam besucht die Kita West"]}).text).toContain(fact.value);
  expect(turn("Welche Kita besucht Sam?",saved).text).not.toContain(fact.value);
  expect(editMemory(saved,memoryCommand("Welche Schule besucht Sam?")!,new Date(fact.validUntil),graph).text).not.toContain(fact.value);
});

it("forgets grants and facts together, without disturbing explicit notes",()=>{
  for (const cmd of ["Lernen aus","Schulwissen löschen für Sam"]) {
    const next=turn(cmd,saved).next!;
    expect(next.learning).toEqual([]);
    expect(next.notes).toEqual(base.notes);
    expect(learn(next.learning!,graph,id,fact,true,now)).toBeUndefined();
  }
  expect(turn("Vergiss alles",saved).next).toBeNull();
});

it("rejects replays, stale events and contradictions unless explicitly corrected",()=>{
  const later=new Date(now.getTime()+1000);
  const updated={...fact,event:"b".repeat(64),value:"Neue Schule",observed:later.toISOString()};
  expect(learn(saved.learning!,graph,id,fact,true,later)).toBeUndefined();
  expect(learn(saved.learning!,graph,id,updated,false,later)).toBeUndefined();
  const next=learn(saved.learning!,graph,id,updated,true,later)!;
  expect(next[0].fact?.value).toBe(updated.value);
  expect(learn(next,graph,id,fact,true,later)).toBeUndefined();
});
