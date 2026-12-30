import { expect,it,vi } from "vitest";
import { scopedLocalEvidence,hasLocalHit,scopedPlans,localEvidence,rankPlans, type PrivateQuery } from "../plan-search";
import { memorySchema, type Memory } from "../memory";
import { revisePlan, plansAt } from "../plan-history";

const responses = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/api-usage", () => ({ withUsageScope: (_scope: unknown, run: () => unknown) => run() }));
vi.mock("@/lib/ai/chat-client", () => ({
  chatClient: () => ({
    embeddings: { create: async () => ({ data: [0, 1].map(index => ({ index, embedding: Array(1536).fill(0) })) }) },
    responses: { create: responses },
  }),
}));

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
    {memberId:child,relationship:"child",since,versions:[{...item,event:"f".repeat(64),statement:"Bus"}]}]};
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

it("keeps implicit follow-ups on the authorized child's trip without switching to the parent's train", () => {
  const parentTrip = { ...item, statement: "Mein Zug fährt um 8 Uhr." };
  const childTrip = { ...item, event: "b".repeat(64), statement: "Isas Zug fährt um 12 Uhr." };
  const data = { ...memory, plans: [
    { ...memory.plans![0], versions: [parentTrip] },
    { ...memory.plans![1], versions: [childTrip] },
  ] };
  const previous = { ...q, subject: "previous" as const };
  const ask = "Wann fährt der?";
  expect(scopedPlans(data, graph, ask, previous, now, childTrip.event).map(p => p.statement)).toEqual([childTrip.statement]);
  expect(scopedPlans(data, { ...graph, edges: [] }, ask, previous, now, childTrip.event)).toEqual([]);
  expect(scopedPlans(data, graph, ask, previous, now)).toEqual([]);
  expect(scopedPlans(data, graph, "Und Kai?", previous, now, childTrip.event)).toEqual([]);
  expect(scopedPlans(data, graph, ask, previous, new Date(item.expires), childTrip.event)).toEqual([]);
  expect(scopedPlans(data, graph, ask, { ...previous, subject: "self" }, now, childTrip.event)
    .map(p => p.statement)).toEqual([parentTrip.statement]);
});

it("can answer a cancellation without reactivating the trip", () => {
  const statement = "Wir haben die Tour abgesagt.";
  const state = revisePlan(memory, graph, self, now, {
    ...item, statement, event: "c".repeat(64), observed: now.toISOString(), replaces: item.event, cancel: true,
  })!;
  const query = { ...q, subject: "self" as const, anchor: "Tour" };
  const lookup = (data: Memory) => scopedPlans(data, graph, "Findet die Tour statt?", query, now);
  expect(plansAt(state, graph, now).filter(v => v.member === self)).toEqual([]);
  expect(lookup(memorySchema.parse(state)).map(v => v.statement)).toEqual([statement]);
  expect(scopedPlans(state, { ...graph, actor: crypto.randomUUID() }, "Tour?", query, now)).toEqual([]);
  expect(scopedPlans(state, graph, "Tour?", query, new Date("2026-04-06"))).toEqual([]);
  expect(scopedPlans(state, graph, "Wann?", { ...q, subject: "previous" }, now, item.event)).toEqual([]);
  const resumed = revisePlan(state, graph, self, now, {
    ...item, event: "d".repeat(64), observed: now.toISOString(), statement: "Die Tour findet doch statt.",
  })!;
  expect(lookup(resumed).map(v => v.statement)).toEqual(["Die Tour findet doch statt."]);
});

it("passes cancellation status through selection and verification to the final answer", async () => {
  const { searchPlans } = await import("../plan-search");
  const statement = "Die Tour ist abgesagt.";
  const answer = "Nein, die Tour findet nicht statt.";
  const [trip] = scopedPlans(memory, graph, "Tour?", { ...q, subject: "self" }, now);
  const completed = (output: object) => ({ status: "completed", output_text: JSON.stringify(output) });
  responses.mockResolvedValueOnce(completed({ index: 0, evidence: statement, answer, day: null, when: null, hint: null }))
    .mockResolvedValueOnce(completed({ relevant: true, entailed: true, timeConsistent: true, dateSupported: false, open: false, repeatsAnswer: false }));
  const result = await searchPlans(actor, "Findet die Tour statt?", [{ ...trip, statement, cancelled: true, observed: new Date().toISOString(), expires: new Date(Date.now()+60000).toISOString() }]);
  expect(JSON.parse(responses.mock.calls[0][0].input).options[0].cancelled).toBe(true);
  expect(JSON.parse(responses.mock.calls[1][0].input).cancelled).toBe(true);
  expect(result).toMatchObject({ text: answer, watch: false });
});

it("prefers literal items over coincidental suffixes without resolving genuine ambiguity",()=>{
  const notes=["Die Harke ist immer in der Garage","Rasentrimmer im Gartenhaus"];
  expect(localEvidence({...memory,notes},"Wo ist der Rasentrimmer?","Rasentrimmer")).toEqual(notes.slice(1));
  notes.push("Rasentrimmer im Schuppen");
  expect(localEvidence({...memory,notes},"Wo ist der Rasentrimmer?","Rasentrimmer")).toEqual(notes.slice(1));
  expect(localEvidence({...memory,notes},"Trimmer?","Trimmer")).toEqual(notes.slice(1));
});
