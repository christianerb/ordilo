import { it, expect, vi } from "vitest";
import { observePlan,planSubject } from "../observe-plan";
import { plansAt } from "../plan-history";
import type { Memory } from "../memory";

const create=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/ai/chat-client",()=>({chatClient:()=>({responses:{create}})}));
vi.mock("@/lib/analytics/api-usage",()=>({withUsageScope:(_:unknown,run:()=>unknown)=>run()}));

const actor=crypto.randomUUID();
const member=crypto.randomUUID();
const graph={actor,members:[{id:member,name:"Mio",birthdate:null,linked_user_id:actor},
  {id:crypto.randomUUID(),name:"Ola",birthdate:null,linked_user_id:null}],edges:[]};
const now=new Date();
const memory:Memory={version:1,notes:[],plans:[{memberId:member,relationship:"self",since:now.toISOString(),versions:[]}]};
const input={actor,member,graph,memory,observed:now,source:"text" as const,event:"a".repeat(64),text:"We are taking the tram to the concert."};
const sample={speaker:true,subject:"",intent:"new",topic:"concert",anchor:7,previous:null,evidence:input.text};
function reply(item:unknown) {
  create.mockResolvedValueOnce({status:"completed",output_text:JSON.stringify(item)});
}
it("accepts a grounded first-person decision and rejects generated details",async()=>{
  reply(sample);
  const next=await observePlan(input,now);
  expect(plansAt(next!,graph,now)[0].topic).toBe("concert");
  expect(plansAt(next!,graph,now)[0].statement).toBe(input.text);
  reply({...sample,topic:"concert trip"});
  expect(plansAt((await observePlan(input,now))!,graph,now)[0].topic).toBe("concert");
  for(const delta of [{evidence:"At five"},{topic:"fabrication"},{topic:"concert trip",anchor:-1},{topic:"concert trip",anchor:10},{topic:"concert trip",anchor:null},{evidence:"We are taking"},{previous:0},{speaker:false,subject:"Ola"},{intent:"ignore"}]) {
    reply({...sample,...delta});
    expect(await observePlan(input,now)).toBeUndefined();
  }
});
it("never sends pure third-party or opted-out input to extraction, while allowing first-person family plans",async()=>{
  create.mockClear();
  expect(planSubject(graph,memory,"Mio und Ola fahren zusammen")).toBeUndefined();
  expect(await observePlan({...input,text:"Ola will travel."},now)).toBeUndefined();
  expect(await observePlan({...input,memory:{...memory,learningOff:true}},now)).toBeUndefined();
  expect(await observePlan({...input,memory:{...memory,disabledPlans:[member]}},now)).toBeUndefined();
  expect(create).not.toHaveBeenCalled();
  // First-person family plans mentioning a partner or multiple family members belong to the speaker.
  expect(planSubject(graph,{version:1,notes:[]},"Morgen fahre ich mit Ola an die Ostsee",now)?.id).toBe(member);
  expect(planSubject(graph,{version:1,notes:[]},"Wir fahren morgen mit Mio und Ola in den Zoo",now)?.id).toBe(member);
});

it("resolves current first-person plans independently of a previous school subject", async () => {
  const {planSubject} = await import("../observe-plan");
  const child = {id:crypto.randomUUID(), name:"Lu", linked_user_id:null, birthdate:null};
  const family = {...graph, members:[...graph.members, child]};
  expect(planSubject(family,memory,input.text,now)?.id).toBe(member);
  expect(planSubject(family,memory,input.text,new Date(+now-1))).toBeUndefined();
  expect(planSubject(family,memory,"Lu takes the train.",now)).toBeUndefined();
});

it("rejects a topic word outside the decision even when it prefixes another word",async()=>{
  for (const topic of ["Bus","Bus trip"]) {
    reply({...sample,topic,anchor:0,evidence:"Wir fahren zum Buschfest."});
    expect(await observePlan({...input,text:"Bus fällt aus. Wir fahren zum Buschfest."},now)).toBeUndefined();
  }
});

it("requires a fresh grant and independent agreement before replacing a plan across languages", async () => {
  reply(sample);
  const old = (await observePlan(input, now))!;
  const later = new Date(+now + 14 * 86400000);
  const current = "Al concierto iremos en tren, no en tranvía.";
  const onCandidate = vi.fn();
  const change = { ...input, memory: old, observed: later, event: "b".repeat(64), text: current, onCandidate };
  const proposal = { ...sample, intent: "correction", evidence: current, anchor: null, previous: 0 };
  const accepted = { intent: "correction", previous: 0, selfContained: true };
  for (const delta of [{ previous: 1 }, { intent: "unclear" }, { intent: "cancel" }, { selfContained: false }]) {
    reply(proposal);
    reply({ ...accepted, ...delta });
    expect(await observePlan(change, later)).toBeUndefined();
  }
  expect(onCandidate).toHaveBeenCalledTimes(4);
  create.mockClear();
  reply(proposal);
  expect(await observePlan({ ...change, reauthorize: async () => false }, later)).toBeUndefined();
  expect(create).toHaveBeenCalledOnce();
  reply(proposal);
  reply(accepted);
  const next = (await observePlan(change, later))!;
  const verify = create.mock.calls.at(-1)![0];
  expect(verify.store).toBe(false);
  expect(verify.tools).toBeUndefined();
  expect(JSON.parse(verify.input).previous).toEqual([{ statement: input.text, observed: now.toISOString() }]);
  expect(plansAt(next, graph, later).map(p => p.statement)).toEqual([current]);
  expect(plansAt(next, graph, later, now).map(p => p.statement)).toEqual([input.text]);
  for (const denied of [{ learningOff: true }, { disabledPlans: [member] }]) {
    expect(plansAt({ ...next, ...denied }, graph, later, now)).toEqual([]);
    expect(plansAt({ ...next, ...denied }, graph, later)).toEqual([]);
  }
});
