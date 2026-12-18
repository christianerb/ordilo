import {randomUUID} from "node:crypto";
import {expect,it} from "vitest";
import {explainRecall,readDetail,routineEvidence} from "../recall";
import {focusFor} from "../family-focus";
import {editMemory,memoryCommand,type Memory} from "../memory";
import {learn,validUntil} from "../learning";

const actor=randomUUID(),me=randomUUID(),child=randomUUID();
const family={revision:"f".repeat(64),graph:{actor,members:[
  {id:me,name:"Ari",linked_user_id:actor,birthdate:null},
  {id:child,name:"Jo",linked_user_id:null,birthdate:null}],
  edges:[{member_id:child,related_member_id:me,role:"Sohn"}]}};
const revision=randomUUID(), now=new Date("2026-03-20T23:15:00Z");
const base:Memory={version:1,notes:[]};
const write=(msg:string,state=base)=>editMemory(state,memoryCommand(msg)!,now,family.graph).next!;
const allowed=write("Schulwissen erlauben für Jo");
const state={...allowed,learning:learn(allowed.learning!,family.graph,child,{
  institution:"school",value:"Schule Ost",observed:now.toISOString(),validUntil:validUntil(now),
  source:"text",event:"a".repeat(64),
},false,now)};
const query=memoryCommand("Welche Schule besucht Jo?")!;
const result=editMemory(state,query,now,family.graph);
const focus=focusFor(query,[],family,revision,result.schoolMember)!.familyFocus!;

it("closes a learned gap without copying content into the context and checks the source again",()=>{
  expect(focus.gap).toBeFalsy();
  expect(JSON.stringify(focus)).not.toContain("Schule Ost");
  expect(explainRecall(focus,"How do you know?",family,state,revision,now)).toContain("21.3.2026");
  expect(explainRecall(focus,"Und Ari?",family,state,revision,now)).toBeUndefined();
  expect(explainRecall(focus,"Warum?",family,base,revision,now)).toBeUndefined();
  expect(explainRecall(focus,"Warum?",family,state,randomUUID(),now)).toBeUndefined();
  expect(explainRecall(focus,"Warum?",family,state,revision,new Date(validUntil(now)))).toBeUndefined();
  expect(explainRecall(focus,"Warum?",{...family,revision:"different"},state,revision,now)).toBeUndefined();
  expect(explainRecall(focus,"Warum?",{...family,graph:{...family.graph,actor:randomUUID()}},state,revision,now)).toBeUndefined();
});

it("resolves one field for one authorized person or abstains",()=>{
  const memory=write("Merk dir Vorliebe für Jo: Bananen",write("Merk dir Routine für Jo: samstags Musik"));
  const request={field:"preference",activity:null,weekday:null,person:null,relative:null} as const;
  const read=(text:string,context=focus)=>readDetail(request,text,family,memory,revision,now,context);
  expect(read("What does he like?")?.text).toContain("Bananen");
  expect(read("What does he like?")?.text).not.toContain("Musik");
  expect(read("Und Ari?")).toBeUndefined();
  expect(read("Was mag er?",{...focus,memory:null})).toBeUndefined();
  expect(readDetail({...request,relative:"son"},"¿Qué le gusta a mi hijo?",family,memory,revision,now)?.text).toContain("Bananen");
  expect(readDetail({...request,relative:"daughter"},"My daughter?",family,memory,revision,now)).toBeUndefined();
  const duplicate={...family,graph:{...family.graph,members:[...family.graph.members,{...family.graph.members[1],id:randomUUID()}]}};
  expect(readDetail({...request,person:"Jo"},"Jo?",duplicate,memory,revision,now)).toBeUndefined();
  expect(readDetail({...request,person:"Jo"},"Ari?",family,memory,revision,now)).toBeUndefined();
});

it("keeps activity and weekday filters on direct questions and skips expired evidence",()=>{
  const memory=write("Merk dir Routine für Jo: montags Chor",write("Merk dir Routine für Jo: dienstags Training"));
  const gap={field:"routine",person:"Jo",day:"montags"} as const;
  expect(routineEvidence(gap,family.graph,memory,now)?.text).toBe("„montags Chor“");
  expect(routineEvidence({...gap,activity:"Training"},family.graph,memory,now)).toBeUndefined();
  expect(routineEvidence(gap,family.graph,memory,new Date(now.getTime()+90*86400000))).toBeUndefined();
});

it("rejects swapped relationship plans and restricts routine evidence to the requested topic",()=>{
  const memory=write("Merk dir Routine für Jo: montags Chor",write("Merk dir Routine für Jo: dienstags Training"));
  const request={field:"routine",person:null,relative:"son",activity:null,weekday:null} as const;
  const daughter=randomUUID();
  const both={...family,graph:{...family.graph,members:[...family.graph.members,{...family.graph.members[1],id:daughter,name:"Ava"}],
    edges:[...family.graph.edges,{member_id:daughter,related_member_id:me,role:"Tochter"}]}};
  for(const text of ["meine Tochter montags","my daughter on Mondays","mi hija el lunes","mia figlia lunedì"])
    expect(readDetail(request,text,both,memory,revision,now)).toBeUndefined();
  expect(readDetail(request,"my son on Mondays",both,memory,revision,now)?.text).toBe("„montags Chor“");
  expect(readDetail({...request,weekday:2},"my son on Mondays",both,memory,revision,now)).toBeUndefined();
  expect(readDetail({...request,activity:"Training"},"Wann hat mein Sohn Training?",both,memory,revision,now)?.text).toBe("„dienstags Training“");
  expect(readDetail({...request,activity:"Chor"},"Wann hat mein Sohn Training?",both,memory,revision,now)).toBeUndefined();
});
