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
