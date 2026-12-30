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
const query={kind:"family",field:"school",person:"jo",institution:"schule"} as const;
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

it("keeps a favorite color correction separate from other food preferences",async()=>{
  const {applyEveryday}=await import("../everyday");
  const save=(memory:Memory,text:string,value:string,previous:string|null=null)=>
    applyEveryday(memory,family.graph,child,text,{intent:previous?"correction":"assertion",
      field:"preference",person:"Jo",value,previous},now,"text",now)!;
  const snack=save(base,"Jo liebt Mangoquark.","Mangoquark");
  const first=save(snack,"Jos Lieblingsfarbe ist Türkis.","Türkis");
  const changed=save(first,"Jos Lieblingsfarbe ist jetzt Lila statt Türkis.","Lila","Türkis");
  const request={field:"preference",person:"Jo",relative:null,activity:null,weekday:null} as const;
  expect(readDetail(request,"Welche Farbe mag Jo?",family,snack,revision,now)).toBeUndefined();
  expect(readDetail(request,"Welche Farbe mag Jo?",family,changed,revision,now)?.text).toBe("Lila.");
  expect(changed.details?.map(d=>d.value)).toEqual(["Mangoquark","Lila"]);
});

it("reuses literal categories for old food preferences and corrections without a prior value",async()=>{
  const {applyEveryday}=await import("../everyday");
  const old:Memory={...base,details:["Erdbeereis","Reis","Milchreis","Kokosreis","Türkis","Zitroneneis"].map(value=>({
    member:child,kind:"preference",value,relationship:"child",observed:now.toISOString(),source:"text",
  }))};
  const request={field:"preference",person:"Jo",relative:null,activity:null,weekday:null} as const;
  const ice=readDetail(request,"Welche Eissorte mag Jo?",family,old,revision,now)?.text;
  expect(ice).toBe("Erdbeereis und Zitroneneis.");
  const updated=applyEveryday(old,family.graph,child,"Jos Lieblingsfarbe ist jetzt Lila.",{
    intent:"correction",field:"preference",value:"Lila",previous:null,person:"Jo"},now,"text",now)!;
  expect(updated.details?.map(d=>d.value)).toEqual(["Erdbeereis","Reis","Milchreis","Kokosreis","Zitroneneis","Lila"]);
});

it("matches a short correction against a previously learned full predicate only in the same category",async()=>{
  const {applyEveryday}=await import("../everyday");
  const old:Memory={...base,details:[{member:child,kind:"preference",value:"Lieblingsfarbe ist Türkis",category:"Farbe",
    relationship:"child",observed:now.toISOString(),source:"text"}]};
  const change=(previous:string)=>applyEveryday(old,family.graph,child,"Jos Lieblingsfarbe ist jetzt Lila statt "+previous+".",{
    intent:"correction",field:"preference",value:"Lieblingsfarbe ist jetzt Lila",previous,person:"Jo"},now,"text",now);
  expect(applyEveryday(old,family.graph,child,"Türkis ist nicht mehr Jos Lieblingsfarbe.",{
    intent:"withdraw",field:"preference",person:"Jo",value:"Türkis",previous:null},now,"text",now)?.details).toEqual([]);
  expect(change("Blau")).toBeUndefined();
  expect(change("Türkis")?.details?.map(d=>d.value)).toEqual(["Lila"]);
});

it("does not discard an identical value in another preference category",async()=>{
  const {applyEveryday}=await import("../everyday");
  const save=(memory:Memory,text:string,value:string,previous:string|null=null)=>
    applyEveryday(memory,family.graph,child,text,{intent:previous?"correction":"assertion",
      field:"preference",person:"Jo",value,previous},now,"text",now)!;
  const fruit=save(base,"Jos Lieblingsobst ist Orange.","Orange");
  const both=save(fruit,"Jos Lieblingsfarbe ist Orange.","Orange");
  const changed=save(both,"Jos Lieblingsfarbe ist jetzt Lila statt Orange.","Lila","Orange");
  expect(changed.details?.map(d=>[d.category,d.value])).toEqual([["Obst","Orange"],["Farbe","Lila"]]);
});

it("learns an explicit color and its correction only for an unambiguous enabled child",async()=>{
  const {explicitColor,applyEveryday}=await import("../everyday");
  const graph={...family.graph,members:family.graph.members.map(m=>m.id===child?{...m,name:"Mila"}:m)};
  const apply=(text:string,state:Memory)=>applyEveryday(state,graph,child,text,explicitColor(graph,child,text),now,"text",now);
  const first=apply("Milas Lieblingsfarbe ist Türkis.",base)!;
  const query={field:"preference",person:"Mila",relative:null,activity:null,weekday:null} as const;
  expect(readDetail(query,"Welche Farbe mag Mila am liebsten?",{...family,graph},first,revision,now)?.text).toBe("Türkis.");
  const changed=apply("Milas Lieblingsfarbe ist jetzt Pink statt Türkis.",first)!;
  expect(readDetail(query,"Was ist Milas Lieblingsfarbe?",{...family,graph},changed,revision,now)?.text).toBe("Pink.");
  expect(apply("Milas Lieblingsfarbe ist Türkis.",{...base,learningOff:true})).toBeUndefined();
  expect(explicitColor(graph,child,"Milas Lieblingsfarbe ist nicht Rot.")).toBeUndefined();
  expect(explicitColor({...graph,members:[...graph.members,{...graph.members[0],name:"Milas"}]},child,"Milas Lieblingsfarbe ist Rot.")).toBeUndefined();
});

it("keeps local hobby values verbatim when switching scripts", () => {
  const memory=write("Merk dir Hobby für Ari: Origami",write("Merk dir Hobby für Ari: Tango"));
  const request={field:"hobby",relative:"self",person:null,activity:null,weekday:null} as const;
  const ask=(language:string,suggest?:string)=>readDetail({...request,language,suggest},
    "空いてる時間どうしよう？",family,memory,revision,now)?.text;
  expect(ask("ja","[activity]はどう？")).toMatch(/^(Origami|Tango)はどう？$/);
  for(const tag of ["ko","ar-EG","ja","pt-BR","zh-Hant-TW","qaa","xx-invalid-9"]) {
    const text=ask(tag);
    expect(text).toContain("Origami");
    expect(text).toContain("Tango");
    expect(text).not.toContain(" und ");
  }
});
