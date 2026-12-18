import { describe, expect, it, vi } from "vitest";
import { eligibleMessage, runLearning } from "../learning";
import type { Inbound } from "../messages";

const text:Inbound={command:"text",text:"Ari besucht die Nordschule.",messageId:"message",to:"recipient"};

describe("learning worker boundary",()=>{
  it("only accepts direct, unquoted text without sensitive spans",()=>{
    expect(eligibleMessage(text)).toBe(true);
    for(const delta of [
      {messageId:undefined},{forwarded:true},{context:"other"},{afterFile:"upload"},
      {text:"¿A qué escuela va Ari?"},{text:"„Ari besucht die Nordschule.“"},
      {text:"Ari https://example.com"},{text:"Lernen aus"},{text:"Ari 123456"},
      {text:"Ari <a>"},{text:"Ari a@example.com"},{text:"a".repeat(601)}
    ]) expect(eligibleMessage({...text,...delta})).toBe(false);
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
      vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING","pilot");
      await runLearning(client,config);
      expect(warn.mock.calls).toEqual([["whatsapp.learning_failed"]]);
    } finally {warn.mockRestore();vi.unstubAllEnvs();}
  });
});
