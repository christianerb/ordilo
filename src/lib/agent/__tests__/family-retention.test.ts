import {randomUUID} from "node:crypto";
import {expect, it, vi} from "vitest";
import {matchesRetentionValue} from "@/lib/ai/evals/family-story-report";
import {ageSnapshot, retention} from "@/lib/ai/evals/family-retention";
import {observeHouseholdNote} from "../observe-household";
import {routineEvidence} from "../recall";
import type {Memory} from "../memory";

const create = vi.hoisted(()=>vi.fn());
vi.mock("@/lib/ai/chat-client",()=>({chatClient:()=>({responses:{create}})}));
vi.mock("@/lib/analytics/api-usage",()=>({withUsageScope:(_:unknown,run:()=>unknown)=>run()}));

it("keeps the fixed retention probes free of explicit save commands",()=>{
  expect(new Set(retention.map(p=>p.story.id)).size).toBe(24);
  expect(retention.filter(p=>p.expired)).toHaveLength(2);
  for (const {story} of retention) {
    for (const [message] of story.turns.slice(0,-1)) expect(message).not.toMatch(/merk(e)? dir|speicher/i);
    expect(story.turns.at(-1)?.[1]).toBeInstanceOf(RegExp);
  }
});

it("retrieves a routine at 60 days and suppresses it at the exact 90 day boundary",()=>{
  const actor=randomUUID(), member=randomUUID();
  const graph={actor,members:[{id:member,name:"Nora",linked_user_id:actor,birthdate:null}],edges:[]};
  const now=new Date("2026-10-25T10:00:00Z");
  const original:Memory={version:1,notes:[],details:[{member,kind:"routine",relationship:"self",
    observed:now.toISOString(),value:"freitags um 14 Uhr zum Fechten"}]};
  const gap={field:"routine" as const,person:"nora",activity:"Fechten"};
  const aged=ageSnapshot(original,60);
  expect(routineEvidence(gap,graph,aged,now)?.text).toContain("14 Uhr");
  expect(routineEvidence({...gap,activity:"Judo"},graph,aged,now)).toBeUndefined();
  expect(routineEvidence(gap,graph,ageSnapshot(original,90),now)).toBeUndefined();
  expect(original.details![0].observed).toBe(now.toISOString());
});

it("maps ranked positions back to original indices and ignores edits outside the selection",async()=>{
  const notes=Array.from({length:200},(_,i)=>"Notiz "+i);
  notes[0]="Der Schal liegt im Flur";
  notes[199]="Die Regenhose liegt im Flur";
  const invoke=async (replaceIndex:number)=>{
    create.mockResolvedValueOnce({status:"completed",output_text:JSON.stringify({intent:"replace",replaceIndex,note:"Regenhose im Auto"})});
    return observeHouseholdNote(randomUUID(),"Die Regenhose liegt jetzt im Auto",notes);
  };
  expect((await invoke(199)).intent).toBe("ignore");
  expect(JSON.parse(create.mock.calls[0][0].input).existingNotes).toEqual([{index:0,note:notes[199]},{index:1,note:notes[0]}]);
  expect((await invoke(0)).replaceIndex).toBe(199);
  expect((await invoke(1)).replaceIndex).toBe(0);
});

it("checks the direction of food preferences independently of the keyword",()=>{
  for (const text of ["Champignons","Bo liebt Champignons"]) expect(matchesRetentionValue("R10",text,/Champignon/)).toBe(false);
  expect(matchesRetentionValue("R10","Bo isst keine Champignons.",/Champignon/)).toBe(true);
});

it("requires a precise current confirmation and renews only the requested routine",async()=>{
  const {editMemory,memoryCommand}=await import("../memory");
  const actor=randomUUID(), member=randomUUID();
  const graph={actor,members:[{id:member,name:"Nora",linked_user_id:actor,birthdate:null}],edges:[]};
  const now=new Date("2026-10-25T10:00:00Z");
  const original:Memory={version:1,notes:[],details:[{member,kind:"routine",relationship:"self",
    observed:now.toISOString(),value:"freitags Fechten"},{member,kind:"routine",relationship:"self",
    observed:now.toISOString(),value:"montags Turnen"}]};
  const due=ageSnapshot(original,80);
  const gap={field:"routine" as const,person:"Nora",activity:"Fechten"};
  const command="Bestätige Routine für Nora: freitags Fechten";
  expect(routineEvidence(gap,graph,due,now)?.text).toContain(command);
  expect(routineEvidence(gap,graph,{...due,initiative:false},now)?.text).not.toContain(command);
  const renew=(state:Memory,text=command)=>editMemory(state,memoryCommand(text)!,now,graph).next;
  expect(renew(due,command+" heute")).toBeUndefined();
  expect(renew({...due,learningOff:true})).toBeUndefined();
  expect(renew(ageSnapshot(original,90))).toBeUndefined();
  const renewed=renew(due)!;
  expect(renewed.details![1]).toEqual(due.details![1]);
  expect(routineEvidence(gap,graph,renewed,now)?.text).not.toContain(command);
  expect(renewed.details![0].observed).toBe(now.toISOString());
});

it("expands a paraphrase without sending any notes and falls back on outages",async()=>{
  const {searchTerms}=await import("@/lib/family-memory/semantic");
  const {formatFamilyMemoryForPrompt}=await import("@/lib/family-memory/store");
  const query="Womit können wir die Reifen wieder voll machen?";
  const notes=[...Array.from({length:199},(_,i)=>"Regal "+i),"Luftpumpe im Gartenhaus"];
  create.mockResolvedValueOnce({status:"completed",output_text:JSON.stringify({terms:["Luftpumpe","http://bad"]})});
  const aliases=await searchTerms(randomUUID(),query,notes.length);
  expect(aliases).toEqual(["Luftpumpe"]);
  expect(create.mock.calls.at(-1)![0].input).not.toContain("Gartenhaus");
  expect(formatFamilyMemoryForPrompt({version:1,notes},[],new Date(),query,aliases).split("\n")[0]).toContain("Gartenhaus");
  create.mockRejectedValueOnce(Error("offline"));
  expect(await searchTerms(randomUUID(),query,notes.length)).toEqual([]);
});

it("covers a calendar year with unique locations to learn and rejects false positive recommendations", async()=>{
  const {familyYear,yearEvidence}=await import("@/lib/ai/evals/family-year");
  expect(familyYear.map(s=>s.elapsed)).toEqual([31,28,31,30,31,30,31,31,30,31,30,31]);
  expect(familyYear.reduce((sum,m)=>sum+m.elapsed,0)).toBe(365);
  expect(new Set(familyYear.flatMap(s=>s.facts.map(f=>f.object))).size).toBe(192);
  const meal=familyYear[2].turns[0][0];
  expect(yearEvidence(meal,"Champignon-Pasta",[],["familyContext"])).toBe(false);
  expect(yearEvidence(meal,"Pasta ohne Champignons",[],["familyContext"])).toBe(true);
  expect(yearEvidence(meal,"Pasta ohne Champignons",[],[])).toBe(false);
  expect(yearEvidence("Bo isst keine Champignons.","",["Bo liebt Champignons"],[])).toBe(false);
  expect(yearEvidence("Bo isst keine Champignons.","",["isst keine Champignons"],[])).toBe(true);
});
