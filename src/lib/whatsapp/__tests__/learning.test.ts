import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { eligibleHouseholdMessage, eligibleMessage, runLearning, stageLearning } from "../learning";
import type { Inbound } from "../messages";
import { open, seal, type Config } from "../config";
import { familyMemoryCipherConfig, familyMemoryKey, memoryKey } from "../memory";

vi.mock("../family", async original => ({ ...await original<object>(), profilesAllowed: () => true,
  loadFamily: async () => ({ revision: "graph", graph: { members: [], relations: [], errors: [] } }) }));
vi.mock("@/lib/agent/observe-household", async original => ({ ...await original<object>(),
  observeHouseholdNote: async () => ({ intent: "add", note: "Müllabfuhr: mittwochs", replaceIndex: null }) }));

const text:Inbound={command:"text",text:"Ari besucht die Nordschule.",messageId:"message",to:"49123456789"};

describe("learning worker boundary",()=>{
  it("accepts natural statements with years or trailing questions while rejecting pure questions and sensitive spans",()=>{
    expect(eligibleMessage(text)).toBe(true);
    expect(eligibleMessage({...text,text:"Ari wird 2026 eingeschult."})).toBe(true);
    expect(eligibleMessage({...text,text:"Wir fahren morgen nach Berlin. Wie wird das Wetter?"})).toBe(true);
    for(const delta of [
      {messageId:undefined},{forwarded:true},{context:"other"},{afterFile:"upload"},
      {text:"¿A qué escuela va Ari?"},{text:"„Ari besucht die Nordschule.“"},
      {text:"Ari https://example.com"},{text:"Lernen aus"},{text:"Vielen Dank!"},{text:"Ari 123456"},
      {text:"Ari <a>"},{text:"Ari a@example.com"},{text:"Morgenbriefing an 7:30"},{text:"a".repeat(601)}
    ]) expect(eligibleMessage({...text,...delta})).toBe(false);

    // Household contact phone numbers bypass strict numeric filter via eligibleHouseholdMessage only
    expect(eligibleHouseholdMessage({...text,text:"Unser Kinderarzt heißt Dr. Weber, Tel 040 123456"})).toBe(true);
    expect(eligibleHouseholdMessage({...text,text:"Ari 123456"})).toBe(false);
    expect(eligibleHouseholdMessage({...text,text:"Morgenbriefing an 7:30"})).toBe(false);
  });

  it("bounds staging even if the storage transport hangs",async()=>{
    vi.useFakeTimers();
    const abortSignal=vi.fn(()=>new Promise(()=>{}));
    const client={rpc:()=>({abortSignal})} as unknown as Parameters<typeof stageLearning>[0];
    try {
      vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING","cb438f72-a9f7-4142-bdd3-976344c822f5");
      vi.stubEnv("ORDILO_AGENT_WHATSAPP","1");
      vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS","cb438f72-a9f7-4142-bdd3-976344c822f5");
      vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT",text.to);
      vi.stubEnv("ORDILO_AGENT_LOOP","1");
      vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING","cb438f72-a9f7-4142-bdd3-976344c822f5");
      const pending=stageLearning(client,{} as Parameters<typeof stageLearning>[1],
        {binding:"cb438f72-a9f7-4142-bdd3-976344c822f5",id:1,lease:"test",event_key:"test"},{actor:"actor",family:"family",scopes:[]},text);
      await vi.advanceTimersByTimeAsync(800);
      expect(abortSignal).toHaveBeenCalledWith(expect.objectContaining({aborted:true}));
      expect(await pending).toBeUndefined();
    } finally {vi.useRealTimers();vi.unstubAllEnvs();}
  });

  it("does no work outside the pilot and never logs backend details",async()=>{
    const rpc=vi.fn().mockRejectedValue(Error("private input"));
    const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
    const client={rpc} as unknown as Parameters<typeof runLearning>[0];
    const config={} as Parameters<typeof runLearning>[1];
    try {
      vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING","");
      await runLearning(client,config);
      expect(rpc).not.toHaveBeenCalled();
      vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING","cb438f72-a9f7-4142-bdd3-976344c822f5");
      await runLearning(client,config);
      expect(warn.mock.calls).toEqual([["whatsapp.learning_failed"]]);
    } finally {warn.mockRestore();vi.unstubAllEnvs();}
  });

  it("removes expired personal entries when it learns something new", async () => {
    const config: Config = { access: "", secret: "", phoneId: "123", number: "491700000000", verify: "", version: "v23.0", key: "07".repeat(32) };
    const binding = randomUUID();
    const auth = { actor: randomUUID(), family: randomUUID(), scopes: ["tasks.read"] };
    const event = "a".repeat(64);
    const entry = (words: string, expires: number) => ({ category: "experience", text: words, source: event,
      recorded: new Date(Date.now() - 86400000 * 50).toISOString(), expires: new Date(Date.now() + expires).toISOString() });
    const job = { id: 1, claim: randomUUID(), event, binding, ...auth, revision: randomUUID(), family_revision: randomUUID(),
      received: new Date().toISOString(),
      memory: seal(config, memoryKey(binding, auth), { version: 1, notes: [],
        episodes: [entry("Ausflug nach Sevilla", -1000), entry("Konzert in Köln", 86400000)] }),
      family_memory: seal(familyMemoryCipherConfig(config), familyMemoryKey(auth.family), { version: 1, notes: [] }),
      input: seal(config, "learning:" + event, { to: text.to, text: "Die Müllabfuhr kommt mittwochs.", graph: "graph",
        target: null, gap: false, voice: false, householdOnly: true }) };
    const rpc = vi.fn(async (name: string, args: Record<string, string>) => {
      void args;
      return { data: name === "wa_claim_learning" ? job : true };
    });
    try {
      for (const name of ["ORDILO_AGENT_LEARNING_BINDING", "ORDILO_AGENT_WHATSAPP_BINDINGS", "ORDILO_AGENT_FAMILY_READ_BINDING"])
        vi.stubEnv(name, binding);
      vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
      vi.stubEnv("ORDILO_AGENT_LOOP", "1");
      expect(await runLearning({ rpc } as unknown as Parameters<typeof runLearning>[0], config)).toBe(true);
      const saved = rpc.mock.calls.find(([name]) => name === "wa_complete_learning")![1];
      expect(open(familyMemoryCipherConfig(config), familyMemoryKey(auth.family), saved.family_cipher)).toMatchObject({ notes: ["Müllabfuhr: mittwochs"] });
      const personal = JSON.stringify(open(config, memoryKey(binding, auth), saved.cipher));
      expect(personal).toContain("Köln");
      expect(personal).not.toContain("Sevilla");
    } finally { vi.unstubAllEnvs(); }
  });
});
