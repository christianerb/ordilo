// @vitest-environment node
import { replySchema } from "../messages";
import { randomBytes, randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { digest, seal, whatsappConfig } from "../config";
import { memoryStore } from "../memory";

const actor = randomUUID(), id = randomUUID(), graphRevision = "a".repeat(64);
vi.mock("../family", () => ({
  loadFamily: async () => ({ revision: graphRevision, graph: {
    actor, members: [{ id, name: "Sam", linked_user_id: actor, birthdate: null }], edges: [],
  } }),
}));

it("restricts the plan overview to the pilot and binds delivery to the earliest expiry", async () => {
  const config = { number: "49123456789", phoneId: "123", access: "", key: randomBytes(32).toString("hex"),
    secret: "", verify: "", version: "v27.0" };
  const job = { id: 1, lease: randomUUID(), binding: randomUUID(), event_key: "test" };
  const auth = { actor, family: randomUUID(), scopes: ["tasks.read"] };
  const key = "memory:" + JSON.stringify([job.binding, actor, auth.family, auth.scopes]);
  const revision = randomUUID(), observed = new Date().toISOString();
  const versions = [2, 1].map(n => ({ observed, event: String(n).repeat(64), topic: "trip"+n,
    source: "text", statement: "kayak"+n, expires: new Date(Date.now()+n*60000).toISOString() }));
  const sealed = seal(config,key,{ version: 1, notes: ["keep"], plans: [
    { memberId: id, relationship: "self", since: observed, versions },
  ] });
  const rpc = vi.fn().mockResolvedValue({ data: { sealed, revision } });
  const store = memoryStore({rpc} as unknown as Parameters<typeof memoryStore>[0],config,job,auth);
  try {
    vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING", randomUUID());
    const hidden = await store.handle({kind:"show"}, config.number);
    expect(hidden?.text).toContain("keep");
    expect(hidden?.text).not.toContain("kayak");
    vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING", job.binding);
    expect(replySchema.parse(await store.handle({kind:"show"}, config.number))).toMatchObject({
      learnedPlan:true, expires:versions[1].expires, memoryRevision:revision,
      familyRevision:graphRevision, text:expect.stringContaining("kayak"),
    });
  } finally { vi.unstubAllEnvs(); }
});

it("does not offer expired or other people's hobbies for a personal suggestion",async()=>{
  const config={number:"49123456789",phoneId:"123",access:"",key:randomBytes(32).toString("hex"),
    secret:"",verify:"",version:"v27.0"};
  const job={id:1,lease:randomUUID(),binding:randomUUID(),event_key:"test"};
  const auth={actor,family:randomUUID(),scopes:["tasks.read"]};
  const key="memory:"+JSON.stringify([job.binding,actor,auth.family,auth.scopes]);
  const revision=randomUUID();
  const rpc=vi.fn();
  const store=memoryStore({rpc} as unknown as Parameters<typeof memoryStore>[0],config,job,auth);
  const otherId=randomUUID(), partner=randomUUID();
  const own={member:id,kind:"hobby",value:"drawing",relationship:"self",observed:new Date().toISOString()};
  for (const [detail,expected] of [
    [own,true],
    [{...own,member:otherId,sharedBy:"Robin"},false],
    [{...own,observed:new Date(Date.now()-181*86400000).toISOString()},false],
    [{...own,relationship:"child",member:randomUUID()},false],
  ] as const){
    const sealed=seal(config,key,{version:1,notes:[],details:[detail]});
    rpc.mockResolvedValue({data:{sealed,revision}});
    const family = async () => ({revision:graphRevision,graph:{actor,edges:[],members:[
      {id,name:"Sam",linked_user_id:actor,birthdate:null},
      {id:otherId,name:"Robin",linked_user_id:partner,birthdate:null},
    ]}});
    expect((await store.profile(undefined, family)).hasPastime).toBe(expected);
    const recall = await store.recall({field:"hobby",relative:"self",person:null,weekday:null,activity:null},
      "Was ist mein Hobby?",config.number);
    expect(recall.text).toContain(expected ? "drawing" : "Zu deinem Hobby weiß ich gerade nichts Aktuelles");
    if (!expected) expect(recall.text).not.toContain("drawing");
    const suggest = (alternative:string) => store.recall({
      field:"hobby",relative:"self",person:null,weekday:null,activity:null,language:"ja",
      suggest:"今日は[activity]はどう？",alternative,
    },"午後は何しよう？",config.number);
    const alt = "気になる本を一章だけ読んでみる？";
    expect(await suggest(alt)).toMatchObject({
      text:expected ? "今日はdrawingはどう？" : alt,personalLookup:true,
    });
    if(!expected) {
      expect((await suggest("https://example.org")).text).not.toContain("example");
      expect((await suggest("[activity]")).text).not.toContain("activity");
    }
  }
});

it("delivers the generic fallback for a malformed invitation without disclosing a hobby", async () => {
  const { drainWhatsApp } = await import("../worker");
  const secret = randomBytes(32).toString("hex");
  try {
    for (const [name, value] of Object.entries({
      APP_SECRET: secret, VERIFY_TOKEN: secret, ACCESS_TOKEN: secret, DATA_KEY: secret,
      NUMBER: "49123456789", PHONE_NUMBER_ID: "123", GRAPH_VERSION: "v23.0",
    })) vi.stubEnv("WHATSAPP_" + name, value);
    vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING", "0");
    const config = whatsappConfig()!;
    const job = { id: 1, lease: randomUUID(), binding: randomUUID(), event_key: "test" };
    const auth = { actor, family: randomUUID(), scopes: ["tasks.read"] };
    const key = "memory:" + JSON.stringify([job.binding, actor, auth.family, auth.scopes]);
    const sealed = seal(config, key, { version: 1, notes: [], details: [
      { member: id, kind: "hobby", relationship: "self", value: "Töpfern", observed: new Date().toISOString() },
    ] });
    const row = { sealed, revision: randomUUID(), context_revision: randomUUID(), family_revision: randomUUID() };
    const rpc = vi.fn().mockResolvedValueOnce({ data: row });
    const store = memoryStore({ rpc } as never, config, job, auth);
    const answer = await store.recall({ field: "hobby", relative: "self", person: null, weekday: null,
      activity: null, language: "de", suggest: "Missing placeholder" }, "Was kann ich machen?", config.number);
    expect(answer).toMatchObject({ text: expect.stringContaining("Spaziergang"), memoryRevision: row.revision,
      contextRevision: row.context_revision, familyMemoryRevision: row.family_revision });
    const send = vi.fn().mockResolvedValue(Response.json({ messages: [{ id: "sent" }] }));
    vi.stubGlobal("fetch", send);
    rpc.mockResolvedValueOnce({ data: { ...job, phase: "outbox", received_at: new Date().toISOString(),
      subject: digest(config, "sender", config.number), payload: seal(config, "outbox:test", { ...answer, to: config.number }) } })
      .mockResolvedValueOnce({ data: auth }).mockResolvedValueOnce({ data: row })
      .mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: null });
    await drainWhatsApp({ rpc } as never);
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0][1].body).not.toContain("Töpfern");
  } finally { vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
});
