import { describe, expect, it, vi } from "vitest";
import { eligibleHouseholdMessage, eligibleMessage, runLearning, stageLearning } from "../learning";
import type { Inbound } from "../messages";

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
});
