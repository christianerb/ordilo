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

it("keeps thirty days of alternating parent updates isolated across three children", () => {
  const members = ["Jona", "Kim", "Mira", "Noa", "Sam"].map((name, i) => ({
    name, id: crypto.randomUUID(), linked_user_id: i < 2 ? crypto.randomUUID() : null, birthdate: null,
  }));
  const children = members.slice(2);
  const parents = members.slice(0, 2);
  const edges = children.flatMap(child => parents.map(parent => ({
    member_id: child.id, related_member_id: parent.id, role: "Kind",
  })));
  const viewers = parents.map(parent => ({ actor: parent.linked_user_id!, members, edges }));
  const current = new Map<string, { event: string; statement: string }>();
  let shared = splitMemory(initial).shared;
  for (let day = 0; day < 30; day++) {
    const time = new Date(Date.UTC(2026, 3, day + 1, 10));
    const child = children[day % children.length];
    const writer = viewers[day % 2];
    const event = (day + 1).toString(16).padStart(64, "0");
    const previous = current.get(child.id);
    const cancel = !!previous && day % 5 === 0;
    const statement = child.name + (cancel ? " sagt ab." : day % 2 ? " fährt mit dem Zug." : " nimmt den Bus.");
    const update = revisePlan(mergeMemory(null, shared), writer, child.id, time, {
      source: day % 2 ? "confirmed_transcript" : "text", event, topic: "Ausflug", statement,
      observed: time.toISOString(), replaces: previous?.event, cancel,
    });
    expect(update).toBeDefined();
    shared = splitMemory(update!).shared;
    if (cancel) current.delete(child.id);
    else current.set(child.id, { event, statement });

    for (const viewer of viewers) {
      const loaded = mergeMemory(null, shared);
      const active = plansAt(loaded, viewer, time);
      for (const member of children) {
        const expected = current.get(member.id);
        expect(active.filter(plan => plan.member === member.id).map(plan => [plan.event, plan.statement]))
          .toEqual(expected ? [[expected.event, expected.statement]] : []);
      }
      expect(plansAt(loaded, { ...viewer, edges: [] }, time)).toEqual([]);
    }
  }
});

it("evicts a cancellation before displacing another current plan", () => {
  let state = saved;
  for (let i = 1; i < 8; i++) {
    state = revisePlan(state, graph, id, now, { ...first, topic: "Tour " + i, event: String(i).repeat(64) })!;
  }
  state = revisePlan(state, graph, id, now, {
    ...first, statement: "Tour 7 fällt aus.", event: "c".repeat(64), replaces: "7".repeat(64), cancel: true,
  })!;
  state = revisePlan(state, graph, id, now, { ...first, topic: "Kino", event: "d".repeat(64) })!;
  expect(plansAt(state, graph, now)).toHaveLength(8);
  expect(plansAt(state, graph, now).map(v => v.topic)).toContain(first.topic);
});
