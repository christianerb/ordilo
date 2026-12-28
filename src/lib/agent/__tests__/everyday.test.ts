import {it,expect} from "vitest";
import {randomUUID} from "node:crypto";
import {applyEveryday,everydaySubject} from "../everyday";
import {editMemory,memoryCommand,memorySchema,type Memory} from "../memory";
import {currentDetails} from "../personal-details";

const id=randomUUID(),actor=randomUUID();
const graph={actor,members:[{id,name:"Noa",linked_user_id:actor,birthdate:null}],edges:[]};
const now=new Date("2026-06-11T12:00Z");
const base:Memory={version:1,notes:[]};
const edit=(text:string,state=base)=>editMemory(state,memoryCommand(text)!,new Date(+now-5000),graph).next!;
const allowed=edit("Hobbys erlauben für Noa");
const raw={field:"hobby",person:"Noa",value:"Tennis",intent:"assertion",previous:null};
const apply=(state:Memory,change={},text="Noa plays Tennis",at=now)=>
  applyEveryday(state,graph,id,text,{...raw,...change},at,"text",now);
it("learns by default for eligible members, honors opt-out, and requires literal evidence",()=>{
  expect(apply(base)?.details?.[0].value).toBe("Tennis");
  expect(apply(edit("Lernen aus"))).toBeUndefined();
  expect(apply(edit("Lernen an", edit("Lernen aus")))?.details?.[0].value).toBe("Tennis");
  expect(apply(allowed,{value:"Ten"})).toBeUndefined();
  expect(apply(allowed,{person:"Bo"})).toBeUndefined();
  expect(apply(allowed,{},undefined,new Date(+now-6000))).toBeUndefined();
  expect(apply(edit("Hobbys löschen für Noa",allowed))).toBeUndefined();
});
it("forgets learned details while preserving explicit entries",()=>{
  const state=memorySchema.parse(apply(edit("Merk dir Vorliebe für Noa: Pfefferminze",allowed)));
  expect(currentDetails(state.details!,graph,"Noa",now)).toHaveLength(2);
  expect(currentDetails(state.details!,graph,"Noa",new Date(+now+181*86400000))).toHaveLength(0);
  expect(currentDetails(state.details!,{...graph,actor:randomUUID()},"Noa",now)).toHaveLength(0);
  for (const command of ["Lernen aus","Hobbys löschen für Noa"])
    expect(edit(command,state).details?.map(d=>d.value)).toEqual(["Pfefferminze"]);
});
it("corrects a single value without overwriting explicit entries",()=>{
  const saved=apply(allowed,{},undefined,new Date(+now-2000))!;
  expect(apply(saved,{intent:"correction",previous:"Tennis",value:"Golf"},"Noa plays Golf instead of Tennis")?.details?.map(d=>d.value)).toEqual(["Golf"]);
  const withdrawn=apply(saved,{intent:"withdraw"})!;
  expect(withdrawn.details).toEqual([]);
  expect(apply(withdrawn,{},undefined,new Date(+now-1000))).toBeUndefined();
  expect(apply(edit("Merk dir Hobby für Noa: Lesen",allowed))).toBeUndefined();
});

it("gives active manual facts priority in either order and honors withdrawal",()=>{
  const learned=apply(allowed,{},undefined,new Date(+now-2000))!;
  const explicit=edit("Merk dir Hobby für Noa: Lesen",learned);
  expect(explicit.details?.map(d=>d.value)).toEqual(["Lesen"]);
  const mixed={...explicit,details:[...explicit.details!,...learned.details!]};
  expect(apply(mixed,{intent:"withdraw"})?.details).toEqual(explicit.details);
  const later=new Date(+now+181*86400000);
  expect(applyEveryday(explicit,graph,id,"Noa plays Tennis",raw,later,"text",later)?.details?.[0].value).toBe("Tennis");
});
it("restricts friends to a single given name on both paths",()=>{
  const state=edit("Freundschaften erlauben für Noa");
  expect(edit("Merk dir Freundschaft für Noa: Alex Müller",state)).toBeUndefined();
  expect(apply(state,{field:"friend",value:"Alex Müller"},"Noa kennt Alex Müller")).toBeUndefined();
  expect(apply(state,{field:"friend",value:"Alex"},"Noa kennt Alex")?.details?.[0].value).toBe("Alex");
});

it("binds first person only to a unique consenting speaker, including implicit subjects", () => {
  const own = {speaker:true, person:"", value:"Origami"};
  for (const text of ["Ich mache Origami", "I enjoy Origami", "Practico Origami", "Faccio Origami"]) {
    expect(apply(allowed,own,text)?.details?.[0]).toMatchObject({member:id,value:"Origami"});
  }
  expect(apply(allowed,own,"Meine Tochter macht Origami")).toBeUndefined();
  expect(apply(edit("Lernen aus"),own,"I enjoy Origami")).toBeUndefined();
  expect(apply(allowed,{...own,speaker:false},"I enjoy Origami")).toBeUndefined();
  const ambiguous = {...graph,members:[...graph.members,{...graph.members[0],id:randomUUID()}]};
  expect(applyEveryday(allowed,ambiguous,id,"I enjoy Origami",{...raw,...own},now,"text",now)).toBeUndefined();
});

it("never carries an open school question into an unrelated speaker update", () => {
  const turn = {gap:true, target:randomUUID()};
  expect(everydaySubject(graph, "I play badminton", turn)).toBe(id);
  expect(everydaySubject(graph, "My daughter plays badminton", turn)).toBeUndefined();
});

it("replaces only an unambiguous learned value and never guesses a missing predecessor", () => {
  const saved = apply(allowed,{},undefined,new Date(+now-3000))!;
  const update = {speaker:true,person:"",intent:"correction",value:"Golf"};
  expect(apply(saved, update, "Correction, my hobby is Golf")?.details?.map(d=>d.value)).toEqual(["Golf"]);
  expect(apply(saved, {...update,previous:"Chess"}, "Golf instead of Chess")).toBeUndefined();
  const two = apply(saved, {value:"Chess"}, "Noa plays Chess", new Date(+now-2000))!;
  expect(apply(two,update,"Correction, my hobby is Golf")).toBeUndefined();
  expect(apply(edit("Merk dir Hobby für Noa: Lesen"),update,"Correction, my hobby is Golf")).toBeUndefined();
});

it("binds possessives only to an unambiguous enabled profile",()=>{
  const text = "Noas Hobby ist Tennis";
  expect(apply(base,{},text)?.details?.[0].member).toBe(id);
  expect(apply(edit("Hobbys löschen für Noa",allowed),{},text)).toBeUndefined();
  const collision = {...graph,members:[...graph.members,{...graph.members[0],id:randomUUID(),name:"Noas",linked_user_id:null}]};
  expect(applyEveryday(base,collision,id,text,raw,now,"text",now)).toBeUndefined();
});

it("never learns a positive preference by stripping a negation",()=>{
  const text="Noa isst keine Pilze.";
  expect(apply(base,{field:"preference",value:"Pilze"},text)).toBeUndefined();
  expect(apply(base,{field:"preference",value:"isst keine Pilze"},text)?.details?.[0].value).toBe("isst keine Pilze");
});

it("requires a retained negative predicate for corrections too",()=>{
  const saved=apply(base,{field:"preference",value:"Käse"},"Noa mag Käse.")!;
  const correction={intent:"correction",field:"preference",previous:null};
  const text="Korrektur, Noa mag keine Pilze.";
  expect(apply(saved,{...correction,value:"Pilze"},text)).toBeUndefined();
  expect(apply(saved,{...correction,value:"mag keine Pilze"},text)?.details?.map(d=>d.value)).toEqual(["mag keine Pilze"]);
});

it("binds clear friendship statements even after a prior friendship expired",async()=>{
  const {explicitFriend}=await import("../everyday");
  const sentence="Noas beste Freundin heißt Jonna.";
  const prior:Memory={...base,details:[{kind:"friend",member:id,value:"Maja",source:"text",relationship:"self",observed:new Date(+now-120*86400000).toISOString()}]};
  const match=explicitFriend(graph,id,sentence);
  expect(applyEveryday(prior,graph,id,sentence,match,now,"text",now)?.details?.map(d=>d.value)).toEqual(["Jonna"]);
  expect(applyEveryday(edit("Lernen aus"),graph,id,sentence,match,now,"text",now)).toBeUndefined();
  expect(explicitFriend(graph,id,"Noas beste Freundin heißt Jonna?")).toBeUndefined();
  expect(explicitFriend(graph,id,"Noas beste Freundin heißt Jonna Weber.")).toBeUndefined();
});
