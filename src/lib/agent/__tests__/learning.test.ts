import { expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { editMemory, memoryCommand, memorySchema, type Memory } from "../memory";
import { authorizedMember, learn, type LearnedFact } from "../learning";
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
  const disputed=learn(saved.learning!,graph,id,updated,false,later)!;
  expect(JSON.stringify(disputed)).not.toContain(fact.value);
  const state={...saved,learning:disputed};
  const query=memoryCommand("Welche Schule besucht Sam?")!;
  expect(editMemory(state,query,later,graph).text).toContain("unterschiedliche Angaben");
  expect(learn(disputed,graph,id,fact,true,later)).toBeUndefined();
  const resolved=new Date(later.getTime()+1000);
  const confirmed=learn(disputed,graph,id,{...updated,event:"c".repeat(64),observed:resolved.toISOString()},true,resolved)!;
  expect(editMemory({...saved,learning:confirmed},query,resolved,graph).text).toContain(updated.value);
  const next=learn(saved.learning!,graph,id,updated,true,later)!;
  expect(next[0].fact?.value).toBe(updated.value);
  expect(learn(next,graph,id,fact,true,later)).toBeUndefined();
});

it("uses the current relationship and immutable member identity, even after a rename",()=>{
  const relative={kind:"family",field:"school",person:"",relation:"tochter"} as const;
  const renamed={...graph,members:[graph.members[0],{...graph.members[1],name:"Robin"}],
    edges:[{...graph.edges[0],role:"Tochter"}]};
  expect(editMemory(saved,relative,now,renamed).text).toContain(fact.value);
  expect(editMemory(saved,relative,now,graph).text).not.toContain(fact.value);
  expect(editMemory({...saved,notes:["Sam ist meine Tochter"]},relative,now,graph).text).not.toContain(fact.value);
  const replaced={...graph,members:[graph.members[0],{...graph.members[1],id:randomUUID()}]};
  expect(turn("Welche Schule besucht Sam?",saved,replaced).text).not.toContain(fact.value);
  const swapped={...graph,members:[{...graph.members[0],linked_user_id:null},{...graph.members[1],linked_user_id:graph.actor}]};
  expect(turn("Welche Schule besucht Sam?",saved,swapped).text).not.toContain(fact.value);
  expect(turn("Automatisches Lernen",saved,swapped).text).not.toContain(fact.value);
});

it("checks observation and expiry on every read including status",()=>{
  for (const date of [new Date(now.getTime()-1),new Date(fact.validUntil)]) {
    for (const query of ["Automatisches Lernen","Welche Schule besucht Sam?"])
      expect(editMemory(saved,memoryCommand(query)!,date,graph).text).not.toContain(fact.value);
  }
  expect(editMemory(saved,memoryCommand("Welche Schule besucht Sam?")!,new Date(now.getTime()+86400000),graph).text).toContain(fact.value);
});

it.each([["Rolle","Klassensprecher",365],["Routine","mittwochs Chor",90],["Vorliebe","Lesen",180],["Ereignis","Erster Schultag",7]] as const)(
  "keeps explicit %s details private, independently expiring and separate from grants", (label,value,days)=>{
    const description=label+" für Sam: "+value;
    const cmd="Merk dir "+description;
    const next=turn(cmd,saved).next!;
    expect(next.learning).toEqual(saved.learning);
    expect(next.notes).toEqual(base.notes);
    expect(turn("Was hast du dir gemerkt?",next).text).toContain(value);
    expect(turn("Was hast du dir gemerkt?",next,{...graph,edges:[]}).text).not.toContain(value);
    expect(editMemory(next,{kind:"show"},new Date(now.getTime()+days*86400000),graph).text).not.toContain(value);
    expect(turn("Vergiss "+description,next).next?.details).toEqual([]);
    expect(turn(cmd+"?",saved).next).toBeUndefined();
    expect(turn(cmd+" 123456",saved).next).toBeUndefined();
    expect(turn(cmd,saved,{...graph,edges:[]}).next).toBeUndefined();
    expect(JSON.stringify(publicProfile(next))).not.toContain(value);
  });

it("keeps conflicting events in the same second unresolved in either order",()=>{
  const other={...fact,event:"d".repeat(64),value:"Neue Schule"};
  for(const [a,b] of [[fact,other],[other,fact]]) {
    const first=learn(enabled.learning!,graph,id,a,false,now)!;
    const second=learn(first,graph,id,b,true,now)!;
    expect(second[0].conflict).toBeDefined();
    expect(second[0].fact).toBeUndefined();
  }
});

it("removes exact legacy duplicates without disclosing inaccessible values",()=>{
  const old="Routine für Sam: Musik";
  const stored=turn("Merke dir "+old,{...base,notes:[old,old+" und Sport"]}).next!;
  expect(stored.details).toHaveLength(1);
  const changed={...graph,edges:[]};
  const removed=turn("Vergiss "+old,stored,changed);
  expect(removed.text).toBe(turn("Vergiss "+old,base,changed).text);
  expect(removed.next?.details).toEqual([]);
  expect(removed.next?.notes).toEqual([old+" und Sport"]);
});

it("advances the observation time even when the value stays the same",()=>{
  const latest=new Date(now.getTime()+2000);
  const next=learn(saved.learning!,graph,id,{...fact,event:"b".repeat(64),observed:latest.toISOString()},false,latest)!;
  expect(next[0].fact?.observed).toBe(latest.toISOString());
  expect(learn(next,graph,id,{...fact,event:"c".repeat(64),value:"West",observed:new Date(now.getTime()+1000).toISOString()},true,latest)).toBeUndefined();
});

it("removes old notes without profiles and normalizes terminal punctuation",()=>{
  const value="Routine für Sam: Musik";
  const state=turn("Merk dir "+value,{...base,notes:[value]}).next!;
  const cmd=memoryCommand("Vergiss "+value+"!")!;
  expect(editMemory(state,cmd,now).next?.notes).toEqual([]);
  expect(editMemory(state,cmd,now,graph).next?.details).toEqual([]);
});

it("makes a legacy grant eligible for a fresh decision",()=>{
  const legacy={memberId:id,since:now.toISOString()};
  expect(authorizedMember(graph,legacy)).toBeUndefined();
  const renewed=turn("Schulwissen erlauben für Sam",{...base,learning:[legacy]}).next!;
  expect(authorizedMember(graph,renewed.learning![0])?.id).toBe(id);
});
