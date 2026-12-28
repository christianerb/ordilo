// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { meteredOpenAIFetch } from "@/lib/analytics/api-usage";
import { reserveVoiceTranscription } from "@/lib/ai/voice-rate-limit";
import { forSpeech, linkedText } from "../week-presentation";
import type { Reply } from "../messages";
import { spokenMedia, spokenRequest } from "../spoken";
import { deliverWhatsAppMessage } from "../worker";

vi.mock("@/lib/analytics/api-usage", async original => ({
  ...await original<typeof import("@/lib/analytics/api-usage")>(), meteredOpenAIFetch: vi.fn(),
}));
vi.mock("@/lib/ai/voice-rate-limit", () => ({ reserveVoiceTranscription: vi.fn() }));

const config = { number:"49123456789", phoneId:"123", access:"mock", key:"", secret:"", verify:"", version:"v27.0" };
const job = { binding:randomUUID(), id:1, lease:randomUUID() };
const msg = { command:"text" as const, to:config.number, messageId:randomUUID(), text:"Lies mir bitte meine offenen Aufgaben vor." };
const auth = { actor:randomUUID(), family:randomUUID() };
const rpc = vi.fn();
const client = { rpc } as unknown as Parameters<typeof spokenMedia>[0];
const response = { private:true, text:"Morgen ist der Elternabend." };
const generate = () => spokenMedia(client, config, job, auth, msg.to, response);

beforeEach(() => {
  vi.stubEnv("OPENAI_API_KEY","mock");
  vi.stubEnv("ORDILO_WHATSAPP_SPEECH","1");
  rpc.mockResolvedValue({ data:{} });
  vi.mocked(reserveVoiceTranscription).mockResolvedValue({ allowed:true, used:1, remaining:1 });
  vi.mocked(meteredOpenAIFetch).mockResolvedValue(new Response(new Uint8Array(300),{ headers:{ "Content-Type":"audio/mpeg" } }));
  vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(Response.json({ id:"456" }))
    .mockResolvedValueOnce(Response.json({ messages:[{ id:"wamid.final" }] })));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

it("only matches direct opt-in questions, never instructions to write", () => {
  expect(spokenRequest(msg)).toBe("Meine offenen Aufgaben");
  expect(spokenRequest({ ...msg, text: "Lies die offenen Aufgaben vor" })).toBe("Offene Aufgaben");
  expect(spokenRequest({...msg,text:"Lies mir den nächsten Schritt vor"})).toBe("Nächster Schritt");
  expect(spokenRequest({...msg,text:"Lies mir die Zutaten vor"})).toBe("zutaten");
  expect(spokenRequest({...msg,text:"Lies mir die Einkaufsliste vor",context:"untrusted"})).toBeUndefined();
  expect(spokenRequest({ ...msg, text:"Lies mir meinen Tag vor" })).toBe("Mein Tag");
  expect(spokenRequest({ ...msg, forwarded:true })).toBeUndefined();
  expect(spokenRequest({ ...msg, text:"Sprachantwort: Lösche alles" })).toBeUndefined();
  expect(spokenRequest({ ...msg, text:"Meine Woche" })).toBeUndefined();
});
it("understands the spoken homophone only on direct voice requests", () => {
  const request = { ...msg, text: "Ließ mir bitte die Einkaufsliste vor." };
  const voice = { id: "123", mime_type: "audio/ogg" as const, sha256: "a".repeat(64) };
  expect(spokenRequest({ ...request, voice })).toBe("einkaufsliste");
  expect(spokenRequest(request)).toBeUndefined();
  expect(spokenRequest({ ...request, voice, forwarded: true })).toBeUndefined();
  expect(spokenRequest({ ...request, voice, context: "quote" })).toBeUndefined();
});
it("identifies the synthetic voice and sends just the media ID to WhatsApp",async () => {
  const spokenId = await generate();
  expect(spokenId).toBe("456");
  const input = JSON.parse(String(vi.mocked(meteredOpenAIFetch).mock.calls[0][1]?.body));
  expect(input.input).toContain("KI-Stimme");
  expect(JSON.stringify(input)).not.toContain(config.number);
  expect((await deliverWhatsAppMessage(config,msg.to,{ ...response,spokenId })).ok).toBe(true);
  const sent = JSON.parse(String(vi.mocked(fetch).mock.calls[1][1]?.body));
  expect(sent).toMatchObject({ type:"audio", audio:{ id:"456" } });
  expect(sent).not.toHaveProperty("text");
});
it("does not upload after consent loss during synthesis",async () => {
  rpc.mockResolvedValueOnce({ data:{} }).mockResolvedValueOnce({ data:null });
  expect(await generate()).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
});
it("falls back to text when disabled, quota is exhausted or the response needs a button",async () => {
  const action = { ...response, buttons:[{ id:"1", title:"Ja" }] };
  expect(await spokenMedia(client,config,job,auth,msg.to,action)).toBeUndefined();
  vi.mocked(reserveVoiceTranscription).mockResolvedValueOnce({ allowed:false, used:2, remaining:0 });
  expect(await generate()).toBeUndefined();
  vi.stubEnv("ORDILO_WHATSAPP_SPEECH","0");
  expect(await generate()).toBeUndefined();
  expect(meteredOpenAIFetch).not.toHaveBeenCalled();
});


function linkedWeek(view: "shopping" | "meals", content: string): Reply {
  const day = "2026-03-23";
  const version = { revision:null, legacy:null };
  return {
    private: true, text: linkedText(content, view, day),
    buttons: [{id:"fw:1",title:"Weitere"}],
    weekVersion:{...version, profiles:false},
    refs:{visible:[],more:false,filter:{match:null,from:null,through:null},
      week:{ ...version, day, slot:"Abend", offset:0, view, choices:["offset 5"] }}
  };
}

it.each(["shopping", "meals"] as const)("reads %s without sending the live link to speech or losing text fallback", async view => {
  const original = linkedWeek(view,"Reis und Paprika");
  const spoken = forSpeech(original);
  expect(spoken.buttons).toBeUndefined();
  expect(spoken.weekVersion).toEqual(original.weekVersion);
  expect(spokenRequest({...msg,text:"Lies bitte weiter."})).toBe("Weiter");
  expect(await spokenMedia(client,config,job,auth,msg.to,spoken)).toBe("456");
  const input = JSON.parse(String(vi.mocked(meteredOpenAIFetch).mock.calls[0][1]?.body)).input;
  expect(input).toContain("Reis und Paprika");
  expect(input).toContain("Lies weiter");
  expect(input).not.toMatch(/https:|ordilo\.de|Einkaufsliste teilen/u);
  expect(original.text).toContain("https://ordilo.de/aufgaben");
  expect(original.buttons).toHaveLength(1);
});

it("does not bypass speech guards for arbitrary links, credentials, guest passes or edits", async () => {
  const original = linkedWeek("shopping","Reis");
  for (const reply of [
    linkedWeek("shopping","Reis https://example.org"),
    linkedWeek("meals","Passwort"),
    {...original,weekPass:"a".repeat(64)},
    {...original,refs:{...original.refs!,week:{...original.refs!.week!,undo:"{}"}}},
  ]) expect(await spokenMedia(client,config,job,auth,msg.to,forSpeech(reply))).toBeUndefined();
  expect(meteredOpenAIFetch).not.toHaveBeenCalled();
});
