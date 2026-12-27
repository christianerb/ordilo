// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { open, seal, type Config } from "../config";
import { decodeMergedMemory, familyMemoryKey, memoryKey, memoryStore } from "../memory";
import {
  mergeMemory,
  personalMemorySchema,
  sharedFamilyMemorySchema,
  splitMemory,
  type Memory,
} from "@/lib/agent/memory";
import { currentDetails } from "@/lib/agent/personal-details";
import { explainRecall } from "@/lib/agent/recall";
import type { FamilyGraph } from "@/lib/agent/family-graph";

const config: Config = {
  number: "491701234567",
  phoneId: "123",
  access: "a".repeat(20),
  key: randomBytes(32).toString("hex"),
  secret: "s".repeat(20),
  verify: "v".repeat(20),
  version: "v27.0",
};

describe("shared family_memory multiplayer brain", () => {
  it("splits and merges personal preferences vs shared family knowledge and migrates legacy blobs", () => {
    const legacy: Memory = {
      version: 1,
      short: true,
      emojis: false,
      tone: "direct",
      initiative: true,
      notes: ["Leo hat donnerstags Judo um 16 Uhr", "Wir wohnen in Hamburg"],
    };

    const { personal, shared } = splitMemory(legacy);
    expect(personalMemorySchema.parse(personal)).toEqual({
      version: 1,
      short: true,
      emojis: false,
      tone: "direct",
      initiative: true,
    });
    expect(sharedFamilyMemorySchema.parse(shared)).toEqual({
      version: 1,
      notes: legacy.notes,
    });

    // Legacy fallback when family_memory is not yet initialized
    expect(mergeMemory(legacy, null)).toEqual(legacy);

    // Split merge when family_memory exists
    expect(mergeMemory(personal, shared)).toEqual(legacy);
  });

  it("shares notes and details between two parents on different WhatsApp bindings with independent preferences", async () => {
    const familyId = randomUUID();
    const momActor = randomUUID();
    const dadActor = randomUUID();
    const momBinding = randomUUID();
    const dadBinding = randomUUID();

    let sharedRow: { revision: string; sealed: string } | null = null;
    let momRow: { revision: string; sealed: string } | null = null;
    const dadPersonal = seal(config, memoryKey(dadBinding, { actor: dadActor, family: familyId, scopes: ["tasks.read"] }), {
      version: 1,
      short: true,
      tone: "direct",
    });

    const momRpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
      if (name === "wa_memory_read") {
        return {
          data: {
            revision: momRow?.revision ?? null,
            context_revision: momRow?.revision ?? null,
            sealed: momRow?.sealed ?? null,
            family_revision: sharedRow?.revision ?? null,
            family_context_revision: sharedRow?.revision ?? null,
            family_sealed: sharedRow?.sealed ?? null,
          },
          error: null,
        };
      }
      if (name === "wa_memory_save") {
        expect(args.update_family).toBe(true);
        momRow = { revision: randomUUID(), sealed: String(args.sealed_value) };
        sharedRow = { revision: randomUUID(), sealed: String(args.family_sealed) };
        return { data: true, error: null };
      }
      return { data: null, error: null };
    });

    const momJob = { id: 1, lease: randomUUID(), binding: momBinding, event_key: "e".repeat(64) };
    const momAuth = { actor: momActor, family: familyId, scopes: ["tasks.read"] };
    await memoryStore(
      { rpc: momRpc } as unknown as Parameters<typeof memoryStore>[0],
      config,
      momJob,
      momAuth,
    ).handle({ kind: "add", note: "Mila hat montags Ballett um 17 Uhr" }, config.number);

    expect(sharedRow).not.toBeNull();
    const decodedShared = sharedFamilyMemorySchema.parse(open(config, familyMemoryKey(familyId), sharedRow!.sealed));
    expect(decodedShared.notes).toEqual(["Mila hat montags Ballett um 17 Uhr"]);

    // Dad reads from his own binding with his own personal style ("direct", short: true)
    const dadMerged = decodeMergedMemory(
      config,
      memoryKey(dadBinding, { actor: dadActor, family: familyId, scopes: ["tasks.read"] }),
      familyId,
      { sealed: dadPersonal, family_sealed: sharedRow!.sealed },
    );
    expect(dadMerged.notes).toEqual(["Mila hat montags Ballett um 17 Uhr"]);
    expect(dadMerged.short).toBe(true);
    expect(dadMerged.tone).toBe("direct");
  });

  it("lets a partner read shared self-details and attributes recall to the partner who shared it", () => {
    const momActor = randomUUID();
    const dadActor = randomUUID();
    const momMemberId = randomUUID();
    const dadMemberId = randomUUID();
    const childId = randomUUID();
    const now = new Date("2026-06-10T10:00:00Z");

    const dadGraph: FamilyGraph = {
      actor: dadActor,
      members: [
        { id: momMemberId, name: "Lisa", linked_user_id: momActor, birthdate: null },
        { id: dadMemberId, name: "Christian", linked_user_id: dadActor, birthdate: null },
        { id: childId, name: "Leo", linked_user_id: null, birthdate: null },
      ],
      edges: [
        { member_id: childId, related_member_id: dadMemberId, role: "Kind" },
        { member_id: childId, related_member_id: momMemberId, role: "Kind" },
      ],
    };

    const memory: Memory = {
      version: 1,
      notes: [],
      details: [{
        member: momMemberId,
        kind: "routine",
        value: "dienstags um 18 Uhr Yoga",
        observed: "2026-06-08T09:00:00.000Z",
        source: "text",
        relationship: "self",
        sharedBy: "Lisa",
      }],
      learning: [{
        memberId: childId,
        since: "2026-06-01T00:00:00.000Z",
        relationship: "child",
        fact: {
          value: "Grundschule Nord",
          institution: "school",
          source: "text",
          event: "a".repeat(64),
          observed: "2026-06-09T09:00:00.000Z",
          validUntil: "2027-06-09T09:00:00.000Z",
          sharedBy: "Lisa",
        },
      }],
    };

    // Dad can read Lisa's shared routine
    const lisaDetails = currentDetails(memory.details!, dadGraph, "Lisa", now);
    expect(lisaDetails).toHaveLength(1);
    expect(lisaDetails[0].value).toBe("dienstags um 18 Uhr Yoga");

    // Attribution to Lisa when Dad asks "Woher weißt du das?"
    const rev = randomUUID();
    const graphRev = "b".repeat(64);
    const schoolOrigin = explainRecall(
      { person: "leo", graph: graphRev, memory: rev, evidence: { member: childId, kind: "school" } },
      "Woher weißt du das?",
      { graph: dadGraph, revision: graphRev },
      memory,
      rev,
      now,
    );
    expect(schoolOrigin).toContain("Lisa hat mir am");
    expect(schoolOrigin).toContain("Leo");

    const routineOrigin = explainRecall(
      { person: "lisa", graph: graphRev, memory: rev, evidence: { member: momMemberId, kind: "routine" } },
      "Woher weißt du das?",
      { graph: dadGraph, revision: graphRev },
      memory,
      rev,
      now,
    );
    expect(routineOrigin).toContain("Lisa hat mir das am");
  });
});

it("does not claim the old plan is current while a delivered change is awaiting retry", async () => {
  const revision = randomUUID();
  const rpc = vi.fn().mockResolvedValue({ data: { revision, learning_pending: true, sealed: null } });
  const store = memoryStore({ rpc } as unknown as Parameters<typeof memoryStore>[0], config,
    { id: 2, lease: randomUUID(), binding: randomUUID(), event_key: "a".repeat(64) },
    { actor: randomUUID(), family: randomUUID(), scopes: ["tasks.read"] });
  const result = await store.retrieve({ subject: "self", history: false, name: null, anchor: "Insel" },
    "Wie kommen wir zur Insel?", config.number, revision);
  expect(result.text).toContain("prüfe noch");
  expect(rpc).toHaveBeenCalledOnce();
});

it("hides pending plans from overviews, briefings and model context without losing the saved plan", async () => {
  const family = await import("../family");
  const actor = randomUUID(), memberId = randomUUID(), binding = randomUUID();
  const auth = { actor, family: randomUUID(), scopes: ["tasks.read"] };
  const graph = { actor, members: [{ id: memberId, name: "Alex", linked_user_id: actor, birthdate: null }], edges: [] };
  const loaded = vi.spyOn(family, "loadFamily").mockResolvedValue({ graph, revision: "a".repeat(64) });
  vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING", binding);
  const observed = new Date(Date.now() - 60000).toISOString();
  const sealed = seal(config, memoryKey(binding, auth), { version: 1, notes: [], plans: [
    { memberId, relationship: "self", since: observed, versions: [{
      event: "b".repeat(64), topic: "Tour", statement: "Wir nehmen die Fähre.", source: "text",
      observed, expires: new Date(Date.now() + 60000).toISOString(),
    }] },
  ] });
  const row = { revision: randomUUID(), sealed, learning_pending: true };
  const rpc = vi.fn().mockResolvedValue({ data: row });
  const store = memoryStore({ rpc } as unknown as Parameters<typeof memoryStore>[0], config,
    { binding, id: 2, lease: randomUUID(), event_key: "c".repeat(64) }, auth);
  try {
    for (const pending of [true, false]) {
      row.learning_pending = pending;
      const day = observed.slice(0, 10);
      const overview = await store.handle({ kind: "show" }, config.number);
      const context = await store.sharedContext(config.number);
      const daily = await store.routines(day, config.number);
      const weekly = await store.weekContext(day, day, config.number);
      expect(overview?.text.includes("Fähre")).toBe(!pending);
      expect(context.summary.includes("Fähre")).toBe(!pending);
      expect(daily.plans).toHaveLength(pending ? 0 : 1);
      expect(weekly.plans).toEqual(daily.plans);
    }
  } finally { loaded.mockRestore(); vi.unstubAllEnvs(); }
});

it("keeps explicitly private notes on one binding across shared updates and deletion",async()=>{
  const {editMemory,memoryCommand}=await import("@/lib/agent/memory");
  const actor=randomUUID(),family=randomUUID(),binding=randomUUID(),scopes=["tasks.read"];
  const auth={actor,family,scopes};
  const key=memoryKey(binding,auth);
  const family_sealed=seal(config,familyMemoryKey(family),{version:1,notes:["Blumen im Flur"]});
  const data={sealed:null,family_sealed,revision:null,family_revision:randomUUID()};
  const rpc=vi.fn().mockResolvedValueOnce({data}).mockResolvedValueOnce({data:true});
  const store=memoryStore({rpc} as never,config,{binding,id:1,lease:randomUUID(),event_key:"private"},auth);
  const input="Privat: Überraschung im Schrank";
  await store.handle(memoryCommand(input)!,config.number);
  const save=rpc.mock.calls[1][1];
  expect(save.update_family).toBe(false);
  expect(save.family_sealed).toBeUndefined();
  const personal=decodeMergedMemory(config,key,family,{sealed:save.sealed_value,family_sealed});
  const otherKey=memoryKey(randomUUID(),{...auth,actor:randomUUID()});
  expect(()=>decodeMergedMemory(config,otherKey,family,{sealed:save.sealed_value,family_sealed})).toThrow();
  const other=decodeMergedMemory(config,otherKey,family,data);
  const edit=(state:Memory,text:string)=>editMemory(state,memoryCommand(text)!);
  const list="Meine privaten Notizen";
  expect(edit(other,list).text).not.toContain("Überraschung");
  for (const prefix of ["Merk dir bitte privat: ","Merk dir: Privat: ","Merk dir nur für mich: ","Merk dir als private Notiz: ","Privatnotiz: "]){
    const changed=edit(personal,prefix+"Geschenk im Schrank").next!;
    expect(edit(changed,list).text).toContain("Geschenk im Schrank");
    expect(edit(mergeMemory(null,splitMemory(changed).shared),list).text).not.toContain("Geschenk im Schrank");
    expect(JSON.stringify(splitMemory(changed).shared)).not.toContain("Geschenk");
  }
  expect(edit(personal,"Merk dir das bitte privat Geschenk im Schrank").next).toBeUndefined();
  expect(edit(personal,"Zeige meine Notizen").text).not.toContain("Überraschung");
  const changed=splitMemory(edit(personal,"Merk dir: Teller im Regal").next!);
  expect(JSON.stringify(changed.shared)).not.toContain("Überraschung");
  expect(edit(mergeMemory(changed.personal,changed.shared),list).text).toContain("Überraschung");
  expect(edit(edit(personal,"Vergiss privat: Überraschung im Schrank").next!,list).text).not.toContain("Überraschung");
  expect(edit(personal,"Privat: PIN 1234").next).toBeUndefined();
});

it("never silently turns a shared shopping command into a private entry on legacy storage", async () => {
  const rpc = vi.fn(async () => ({ data: { sealed: null, revision: null } }));
  const store = memoryStore({ rpc } as unknown as Parameters<typeof memoryStore>[0], config,
    { id: 1, lease: randomUUID(), binding: randomUUID(), event_key: "e".repeat(64) },
    { actor: randomUUID(), family: randomUUID(), scopes: ["tasks.read"] });
  const result = await store.handle({ kind: "shopping", op: "add", items: ["Tee"] }, config.number);
  expect(result?.text).toContain("noch nicht verfügbar");
  expect(rpc).toHaveBeenCalledTimes(1);
});

it("shows a private local result without passing the stored answer to the next model turn", async () => {
  const family = await import("../family");
  const { conversationWindow } = await import("@/lib/agent/conversation");
  const { readContext, storeContext } = await import("../context");
  const actor = randomUUID(), binding = randomUUID(), revision = randomUUID();
  const auth = { actor, family: randomUUID(), scopes: ["tasks.read"] };
  const graph = { actor, members: [{ id: randomUUID(), name: "Alex", linked_user_id: actor, birthdate: null }], edges: [] };
  const loaded = vi.spyOn(family, "loadFamily").mockResolvedValue({ graph, revision: "a".repeat(64) });
  const note = "Die Fotobox liegt hinter der Smaragdtür.";
  const sealed = seal(config, memoryKey(binding, auth), { version: 1, notes: [note] });
  const rpc = vi.fn().mockResolvedValue({ data: {revision, sealed} });
  const source = "c".repeat(64);
  const store = memoryStore({rpc} as never, config, {binding,id:2,lease:randomUUID(),event_key:source}, auth);
  try {
    const question = "Was weißt du über die Fotobox?";
    const reply = await store.retrieve({subject:"self",history:false,name:null,anchor:"Fotobox"},question,config.number,revision);
    expect(reply.text).toContain(note);
    const context = readContext(config,binding,auth,{source,sealed:storeContext(config,binding,source,auth,reply.refs!)});
    const next = conversationWindow(context?.exchange,revision,new Date().toISOString());
    expect(JSON.stringify({context,next})).not.toContain("Smaragdtür");
    expect(next.previous).toBeUndefined();
    expect(next.earlier).toEqual([{text:question,at:expect.any(String)}]);
    expect(reply.personalLookup).toBe(true);
    expect(conversationWindow(context?.exchange,randomUUID(),new Date().toISOString()).recent).toEqual([]);
  } finally { loaded.mockRestore(); }
});
