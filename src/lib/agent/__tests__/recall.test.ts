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

it("retains numeric activity qualifiers and carries a narrowed routine into a follow-up",()=>{
  const memory=write("Merk dir Routine für Jo: montags Training U12",write("Merk dir Routine für Jo: dienstags Training U14"));
  const request={field:"routine",person:"Jo",relative:null,activity:"Training U12",weekday:null} as const;
  const result=readDetail(request,"Wann hat Jo Training U12?",family,memory,revision,now)!;
  expect(result.text).toBe("„montags Training U12“");
  const prior={...focus,field:undefined,evidence:result.evidence,activity:result.activity};
  const next={...request,person:null,activity:null,weekday:2};
  expect(readDetail(next,"Und dienstags?",family,memory,revision,now,prior)).toBeUndefined();
  expect(readDetail({...next,weekday:1},"Und montags?",family,memory,revision,now,prior)?.text).toBe(result.text);
  expect(readDetail(request,"Wann hat Jo Training U14?",family,memory,revision,now)).toBeUndefined();
});

it("uses the authenticated speaker before a previous child focus, without relabelling a child", () => {
  const saved = write("Merk dir Hobby für Ari: Segeln");
  const own = {field:"hobby",person:null,relative:"self",weekday:null,activity:null} as const;
  expect(readDetail(own,"What do I do for fun?",family,saved,revision,now,focus)?.person).toBe("ari");
  expect(readDetail(own,"What does Jo do for fun?",family,saved,revision,now,focus)).toBeUndefined();
  expect(readDetail(own,"Was macht mein Sohn?",family,saved,revision,now,focus)).toBeUndefined();
});

it("answers from local private values in the requested language and respects concise mode", () => {
  const memory = write("Merk dir Hobby für Ari: Origami");
  const own = {field:"hobby",person:null,relative:"self",weekday:null,activity:null} as const;
  const result = readDetail({...own,language:"en"},"What is my hobby?",family,memory,revision,now);
  expect(result?.text).toBe("Origami.");
  expect(readDetail(own,"Mein Hobby?",family,{...memory,short:true},revision,now)?.text).toBe("Origami");
  expect(readDetail(own,"Mein Hobby?",family,memory,revision,now)?.text).not.toContain("„");
});

it("does not apply compact continuation formatting to a new topic", () => {
  const saved = write("Merk dir Vorliebe für Ari: Tee");
  const prior = {person:"ari", memory:revision, graph:family.revision, evidence:{member:me,kind:"hobby" as const}};
  const request = {field:"preference",person:null,relative:"self",weekday:null,activity:null} as const;
  expect(readDetail(request,"Was mag ich?",family,saved,revision,now,prior)?.text).toBe("Tee.");
});

it("lists multiple current interests without a guessed predicate",()=>{
  const saved=write("Merk dir Hobby für Jo: Klettern",write("Merk dir Hobby für Jo: Segeln"));
  const request={field:"hobby",person:"Jo",relative:null,weekday:null,activity:null} as const;
  const text=readDetail(request,"Was macht Jo gerne?",family,saved,revision,now)?.text;
  expect(text).toMatch(/^(Segeln und Klettern|Klettern und Segeln)\.$/);
});

it("preserves complete private statements without doubling the subject",()=>{
  const statement="Jo trinkt Tee lieber als Kaffee";
  const saved=write("Merk dir Vorliebe für Jo: "+statement);
  const request={field:"preference",person:"Jo",relative:null,activity:null,weekday:null} as const;
  expect(readDetail(request,"Was mag Jo?",family,saved,revision,now)?.text).toBe(statement);
});

it("only fills an invitation from the speaker's own current hobby",()=>{
  const saved=write("Merk dir Hobby für Ari: Segeln",write("Merk dir Hobby für Jo: Klettern"));
  const request={field:"hobby",relative:"self",person:null,activity:null,weekday:null,
    suggest:"Wie wär’s heute mit [activity]?"} as const;
  const ask=(query:typeof request | Parameters<typeof readDetail>[0],memory=saved,time=now)=>
    readDetail(query,"Ich habe frei. Was könnte ich machen?",family,memory,revision,time);
  expect(ask(request)?.text).toBe("Wie wär’s heute mit Segeln?");
  expect(ask({...request,suggest:"Du könntest [activity] segeln."})?.text).toBe("Segeln?");
  expect(ask({...request,relative:"son"})).toBeUndefined();
  expect(ask({...request,suggest:"[activity] und [activity]"})).toBeUndefined();
  expect(ask({...request,suggest:"https://example.org/[activity]"})).toBeUndefined();
  expect(ask(request,base)).toBeUndefined();
  expect(ask(request,saved,new Date(+now+181*86400000))).toBeUndefined();
});
