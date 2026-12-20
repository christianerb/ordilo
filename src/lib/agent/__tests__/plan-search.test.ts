import { expect,it } from "vitest";
import { scopedLocalEvidence,hasLocalHit,scopedPlans,localEvidence,rankPlans, type PrivateQuery } from "../plan-search";
import type { Memory } from "../memory";

const actor=crypto.randomUUID(), self=crypto.randomUUID(), child=crypto.randomUUID();
const graph={actor,members:[{id:self,name:"Kai",linked_user_id:actor,birthdate:null},
  {id:child,name:"Isa",linked_user_id:null,birthdate:null}],
  edges:[{member_id:child,related_member_id:self,role:"Tochter"}]};
const now=new Date("2026-03-05T00:00:00Z");
const since="2026-03-01T00:00:00Z";
const item={source:"text" as const,topic:"Tour",event:"a".repeat(64),observed:since,expires:"2026-03-15T00:00:00Z",statement:"Fahrrad"};
const memory:Memory={version:1,notes:["Die Mappe Morgenstern liegt auf dem Tisch."],
  topics:[{name:"Wandertag",status:"August",day:"2026-03-01"}],
  plans:[{memberId:self,relationship:"self",since,versions:[item]},
    {memberId:child,relationship:"child",since,versions:[{...item,statement:"Bus"}]}]};
const q:PrivateQuery={subject:"daughter",name:null,anchor:null,history:false};
it("scopes by relationship before ranking and drops unlinked or ambiguous identities",()=>{
  expect(scopedPlans(memory,graph,"Was macht meine Tochter?",q,now).map(v=>v.statement)).toEqual(["Bus"]);
  expect(scopedPlans(memory,{...graph,edges:[]},"Was macht meine Tochter?",q,now)).toEqual([]);
  expect(scopedPlans(memory,graph,"Was macht Isa?",{...q,subject:"self"},now)).toEqual([]);
  expect(scopedPlans(memory,graph,"Und Kai?",{...q,subject:"named",name:"Isa"},now)).toEqual([]);
  expect(scopedPlans(memory,graph,"Und Isa?",{...q,subject:"named",name:"Isa"},now)).toHaveLength(1);
  expect(scopedPlans(memory,graph,"Früher?",{...q,history:true},now)).toEqual([]);
});
it("requires local anchors and keeps explicit notes out of the embedding corpus",()=>{
  expect(localEvidence(memory,"Wandertag?")).toEqual(["August"]);
  expect(localEvidence(memory,"Wo ist Morgenstern?","Morgenstern")).toEqual(memory.notes);
  expect(localEvidence(memory,"Wo ist die Tasche?","Morgenstern")).toEqual([]);
  expect(localEvidence(memory,"Wandertage?")).toEqual([]);
});
it("combines lexical clues and semantic neighbors",()=>{
  const [v]=scopedPlans(memory,graph,"Wie fahren wir?",{...q,subject:"self"},now);
  const items=[v,{...v,statement:"Bus"}];
  expect(rankPlans("transport",items,[[1,0],[0,1],[1,0]])[0].statement).toBe("Bus");
  expect(rankPlans("Fahrrad",items,[[1,0],[0,1],[1,0]])[0].statement).toBe("Fahrrad");
});

it("never substitutes another person's local evidence", () => {
  const data = {...memory, notes:["Isa mag Kletterkurse"]};
  const query = {...q, subject:"named" as const, anchor:"Kletterkurse", name:"Kai"};
  expect(scopedLocalEvidence(data, graph, "Kai und Kletterkurse?", query)).toEqual([]);
  expect(scopedLocalEvidence(data, graph, "Isa und Kletterkurse?", {...query,name:"Isa"})).toEqual(data.notes);
  const home = {version:1 as const, notes:["Wir leben in Bremen","Die Impfpässe von Isa und mir liegen im Flur.","Der Pass liegt im Safe."]};
  expect(hasLocalHit(home, "Wetter in Bremen?")).toBe(true);
  expect(hasLocalHit(home, "Wo ist die Impfpassmappe?")).toBe(false);
  expect(hasLocalHit({version:1,notes:["Der Impfpass liegt im Flur."]}, "Wo ist mein Impfpass?")).toBe(true);
  expect(hasLocalHit({version:1,notes:["Die Dokumentenmappe liegt im Flur."]}, "Wo ist die Mappe?")).toBe(true);
  expect(hasLocalHit(home, "Wo ist der Pass?")).toBe(true);
  expect(scopedLocalEvidence(home, graph, "Wo liegen die Impfpässe?", {subject:"self",name:null,anchor:"Impfpässe",history:false}))
    .toEqual(["Die Impfpässe von Isa und mir liegen im Flur."]);
});
it("compares competing lexical and semantic rankings for the same query", () => {
  const [v]=scopedPlans(memory,graph,"Wie fahren wir?",{...q,subject:"self"},now);
  const candidates = [v, {...v,statement:"Bus"}];
  const vectors = [[1,0],[0,1],[1,0]];
  const winners = (["lexical","semantic","hybrid"] as const).map(mode =>
    rankPlans("Fahrrad", candidates, vectors, mode)[0].statement);
  expect(winners).toEqual(["Fahrrad","Bus","Fahrrad"]);
});

it("does not revive a retired decision through a duplicate note", () => {
  const prior = { ...item, statement: "Wir nehmen die Fähre zur Wolkeninsel.", ended: "2026-03-03T00:00:00Z" };
  const changed = { ...item, event: "b".repeat(64), statement: "Wir nehmen den Zug zur Wolkeninsel.", observed: prior.ended };
  const query = { ...q, subject: "self" as const, anchor: "Wolkeninsel" };
  const question = "Wie kommen wir zur Wolkeninsel?";
  for (const versions of [[prior, changed], [prior]]) {
    const state = { ...memory, notes: [prior.statement.slice(0, -1), "Die Karte der Wolkeninsel liegt im Regal."],
      plans: [{ ...memory.plans![0], versions }] };
    expect(scopedLocalEvidence(state, graph, question, query)).toEqual([state.notes[1]]);
    expect(scopedPlans(state, graph, question, query, now).map(plan => plan.statement))
      .toEqual(versions.length === 2 ? [changed.statement] : []);
  }
});
