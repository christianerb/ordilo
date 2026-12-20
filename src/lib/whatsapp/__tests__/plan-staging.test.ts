// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { digest, open, seal } from "../config";
import { stageLearning } from "../learning";
import { memoryKey } from "../memory";

const actor = randomUUID(), id = randomUUID(), revision = randomUUID(), graph = "a".repeat(64);
vi.mock("../context", () => ({ readContext: () => ({familyFocus:{
  field:"school", gap:true, graph, memory:revision, person:"sky",
}}) }));
vi.mock("../family", () => ({
  profilesAllowed: () => true,
  loadFamily: async () => ({revision:graph, graph:{actor, edges:[], members:[
    { id, name:"Alex", linked_user_id:actor, birthdate:null },
    { id:randomUUID(), name:"Sky", linked_user_id:null, birthdate:null },
  ]}}),
}));

it("stages the speaker's plan after a school question about an ungranted child", async () => {
  const config = { number:"49123456789", phoneId:"123", access:"", key:randomBytes(32).toString("hex"),
    secret:"", verify:"", version:"v27.0" };
  const job = {id:1,lease:randomUUID(),binding:randomUUID(),event_key:"test"};
  const auth = {actor,family:randomUUID(),scopes:["tasks.read"]};
  const grant = {memberId:id,relationship:"self",since:new Date().toISOString()};
  const sealed = seal(config,memoryKey(job.binding,auth),{version:1,notes:[],
    learning:[grant],plans:[{...grant,versions:[]}]});
  const rpc = vi.fn((name:string, args:{cipher?:string}) => ({
    abortSignal: async () => {
      if (name==="wa_memory_read") return {data:{sealed,revision}};
      if (name==="wa_agent_context") return {data:{source:"prior"}};
      return {data:!!args.cipher};
    },
  }));
  try {
    vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING",job.binding);
    await stageLearning({rpc} as unknown as Parameters<typeof stageLearning>[0],config,job,auth,
      {command:"text",text:"We are taking the tram.",messageId:"message",to:config.number});
    const staged = rpc.mock.calls.find(([name]) => name==="wa_stage_learning");
    expect(open(config,"learning:test",staged![1].cipher!)).toMatchObject({target:id,gap:false,selfOnly:true});
    // Also lazily initializes wa_memory on the very first learnable message when no memory row exists yet.
    const lazyRpc = vi.fn((name:string, args:{cipher?:string; initial_memory?:string}) => ({
      abortSignal: async () => {
        if (name==="wa_memory_read") return {data:{sealed:null,revision:null,context_revision:null}};
        if (name==="wa_agent_context") return {data:null};
        return {data:!!args.cipher && !!args.initial_memory};
      },
    }));
    const initial = vi.fn();
    await stageLearning({rpc:lazyRpc} as unknown as Parameters<typeof stageLearning>[0],config,job,auth,
      {command:"text",text:"Morgen fahre ich mit Sky an die Ostsee.",messageId:"message-2",to:config.number}, undefined, initial);
    const lazy = lazyRpc.mock.calls.find(([name]) => name==="wa_stage_learning");
    expect(initial).toHaveBeenCalledWith(digest(config, "initial-memory", lazy![1].initial_memory!));
    expect(lazy?.[1]).toMatchObject({expected_revision:null,initial_memory:expect.any(String)});
    expect(open(config,"learning:test",lazy![1].cipher!)).toMatchObject({target:id,planOnly:true});

    // Voice notes stage automatically without a confirmation button by default.
    const voiceButtonDefault = await stageLearning({rpc} as unknown as Parameters<typeof stageLearning>[0],config,job,auth,
      {command:"text",text:"",voice:{id:"v1",sha256:"abc",mime_type:"audio/ogg"},messageId:"message-v1",to:config.number},
      "We are taking the tram.");
    expect(voiceButtonDefault).toBeUndefined();
    const voiceStageDefault = rpc.mock.calls.filter(([name]) => name==="wa_stage_learning").at(-1);
    expect(voiceStageDefault?.[1]).toMatchObject({voice:false});
    expect(open(config,"learning:test",voiceStageDefault![1].cipher!)).toMatchObject({voice:true});

    // Strict voice transcript confirmation can still be re-enabled via ORDILO_AGENT_VOICE_CONFIRM=1.
    vi.stubEnv("ORDILO_AGENT_VOICE_CONFIRM","1");
    const voiceButtonStrict = await stageLearning({rpc} as unknown as Parameters<typeof stageLearning>[0],config,job,auth,
      {command:"text",text:"",voice:{id:"v2",sha256:"def",mime_type:"audio/ogg"},messageId:"message-v2",to:config.number},
      "We are taking the tram.");
    expect(voiceButtonStrict).toEqual({id:"transcript:test",title:"Stimmt so"});
    const voiceStageStrict = rpc.mock.calls.filter(([name]) => name==="wa_stage_learning").at(-1);
    expect(voiceStageStrict?.[1]).toMatchObject({voice:true});

    // Household facts involving multiple members (no single target or first-person plan) stage as householdOnly.
    vi.stubEnv("ORDILO_AGENT_VOICE_CONFIRM","0");
    await stageLearning({rpc} as unknown as Parameters<typeof stageLearning>[0],config,job,auth,
      {command:"text",text:"Alex und Sky sind jetzt bei Kinderarzt Dr. Müller.",messageId:"message-hh-1",to:config.number});
    const hhStage = rpc.mock.calls.filter(([name]) => name==="wa_stage_learning").at(-1);
    expect(open(config,"learning:test",hhStage![1].cipher!)).toMatchObject({target:null,householdOnly:true});

    // Short non-fact fragments without a target do not stage as household notes.
    const countBefore = rpc.mock.calls.filter(([name]) => name==="wa_stage_learning").length;
    await stageLearning({rpc} as unknown as Parameters<typeof stageLearning>[0],config,job,auth,
      {command:"text",text:"Alex Sky",messageId:"message-hh-2",to:config.number});
    expect(rpc.mock.calls.filter(([name]) => name==="wa_stage_learning")).toHaveLength(countBefore);
  } finally { vi.unstubAllEnvs(); }
});
