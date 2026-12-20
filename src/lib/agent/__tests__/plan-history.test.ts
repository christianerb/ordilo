import {expect, it} from "vitest";
import {mergeMemory, splitMemory, editMemory, memoryCommand, memorySchema, type Memory} from "../memory";
import {plansAt, revisePlan} from "../plan-history";

const actor=crypto.randomUUID(), id=crypto.randomUUID();
const graph={actor,members:[{id,name:"Ari",linked_user_id:actor,birthdate:null}],edges:[]};
const now=new Date("2026-04-04T12:00:00Z");
const before=new Date("2026-04-02T12:00:00Z");
const initial:Memory={version:1,notes:["keep"]};
const allowed=editMemory(initial,memoryCommand("Pläne erlauben für Ari")!,before,graph).next!;
const first={source:"text" as const,statement:"Ich fahre mit dem Rad",topic:"Tour",event:"a".repeat(64),observed:before.toISOString()};
const saved=revisePlan(allowed,graph,id,now,first)!;

it("keeps historical evidence separate from the current plan and ignores replays",()=>{
  const change={...first,replaces:first.event,event:"b".repeat(64),observed:now.toISOString(),statement:"Ich nehme den Zug"};
  const next=memorySchema.parse(revisePlan(saved,graph,id,now,change));
  expect(plansAt(next,graph,now,before).map(v=>v.statement)).toEqual([first.statement]);
  expect(plansAt(next,graph,now).map(v=>v.statement)).toEqual([change.statement]);
  expect(revisePlan(next,graph,id,now,first)).toBeUndefined();
  expect(revisePlan(next,graph,id,now,change)).toBeUndefined();
  expect(plansAt(next,graph,new Date("2026-06-01"),before)).toEqual([]);
});
it("learns by default, never inherits another actor's memory, and blocks revisions after opt-out",()=>{
  expect(plansAt(revisePlan(initial,graph,id,now,first)!,graph,now).map(v=>v.statement)).toEqual([first.statement]);
  expect(plansAt(saved,{...graph,actor:crypto.randomUUID()},now)).toEqual([]);
  expect(plansAt(saved,{...graph,edges:[],members:[]},now)).toEqual([]);
  for(const text of ["Pläne löschen für Ari","Lernen aus","Vergiss alles"]) {
    const next=editMemory(saved,memoryCommand(text)!,now,graph).next;
    expect(next?.plans?.length??0).toBe(0);
    if(next) {
      expect(next.notes).toEqual(initial.notes);
      expect(revisePlan(next,graph,id,now,{...first,event:"d".repeat(64),observed:now.toISOString()})).toBeUndefined();
    }
  }
  // Distinct events observed in the same second both succeed, and >8 plans rotate oldest instead of dropping newest.
  const sameSecond = revisePlan(saved,graph,id,now,{...first,topic:"Schwimmen",statement:"Morgen schwimmen",event:"e".repeat(64),observed:before.toISOString()});
  expect(plansAt(sameSecond!,graph,now)).toHaveLength(2);
  let state = saved;
  for (let i = 1; i <= 9; i++) {
    state = revisePlan(state,graph,id,now,{...first,topic:"Plan"+i,statement:"Plan Nummer "+i,event:String(i).padStart(64,"0"),observed:new Date(+before+i*1000).toISOString()})!;
  }
  expect(plansAt(state,graph,now)).toHaveLength(8);
  expect(plansAt(state,graph,now).some(v=>v.topic==="Plan9")).toBe(true);
});
it("closes a cancelled plan without introducing a replacement",()=>{
  const next=revisePlan(saved,graph,id,now,{...first,cancel:true,replaces:first.event,event:"c".repeat(64),observed:now.toISOString()})!;
  expect(plansAt(next,graph,now)).toEqual([]);
  expect(plansAt(next,graph,now,before)).toHaveLength(1);
});

it("keeps a child's corrected trip current across parents, channels and days", () => {
  const partner = crypto.randomUUID();
  const partnerId = crypto.randomUUID();
  const child = crypto.randomUUID();
  const family = {
    actor,
    members: [...graph.members,
      { id: partnerId, name: "Sam", linked_user_id: partner, birthdate: null },
      { id: child, name: "Kim", linked_user_id: null, birthdate: null },
    ],
    edges: [id, partnerId].map(parent => ({
      member_id: child, related_member_id: parent, role: "Kind",
    })),
  };
  const second = { ...family, actor: partner };
  const trip = { ...first, statement: "Kim nimmt die Fähre." };
  const dayOne = revisePlan(initial, family, child, before, trip)!;
  const transfer = (memory: Memory) => mergeMemory({version: 1}, splitMemory(memory).shared);
  expect(plansAt(transfer(dayOne), second, now).map(v => v.statement)).toEqual([trip.statement]);
  const change = { ...trip, source: "confirmed_transcript" as const, observed: now.toISOString(),
    event: "b".repeat(64), replaces: trip.event, statement: "Kim nimmt den Zug." };
  const dayThree = transfer(revisePlan(transfer(dayOne), second, child, now, change)!);
  const later = new Date("2026-04-10T12:00:00Z");
  for (const viewer of [family, second]) {
    expect(plansAt(dayThree, viewer, later).map(v => v.statement)).toEqual([change.statement]);
    expect(plansAt(dayThree, viewer, later, before).map(v => v.statement)).toEqual([trip.statement]);
    expect(plansAt(dayThree, { ...viewer, edges: [] }, later)).toEqual([]);
    expect(plansAt(dayThree, viewer, new Date("2026-05-05T12:00:00Z"))).toEqual([]);
  }
});
