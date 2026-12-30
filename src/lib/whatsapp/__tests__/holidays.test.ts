// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { readContext, storeContext } from "../context";
import { holidays, pendingBreak } from "../holidays";

vi.mock("@/lib/ai/consent", () => ({hasAiDataSharingConsent: async () => true}));
afterEach(() => vi.unstubAllEnvs());

it("binds only the masked planning request to the open region question", async () => {
  const job = {id:42, lease:"test", binding:"00000000-0000-4000-8000-000000000001",
    event_key:"a".repeat(64), received_at:"2026-03-23T06:09:00.000Z"};
  const auth = {actor:"actor", family:"family", scopes:["tasks.read"]};
  const config = {access:"",secret:"",phoneId:"",number:"",verify:"",version:"",key:"07".repeat(32)};
  const msg = {command:"text" as const, to:"49123456789",
    text:"Zwei freie Werktage am Stück in den Herbstferien. Testperson@example.org"};
  vi.stubEnv("ORDILO_AGENT_WHATSAPP","1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS",job.binding);
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT",msg.to);
  const rpc = vi.fn().mockResolvedValue({data:{kind:"place",name:"Herbstferien",year:null,write:false,plan:true}});
  const client = {rpc} as unknown as Parameters<typeof holidays>[0];
  const lookup = {request:{name:"Herbstferien",year:null,purpose:"plan",region:"unspecified"},
    language:"de",once:false,revision:null} as const;
  const once = await holidays(client,config,job,auth,msg,{...lookup,once:true});
  expect(once?.refs).toBeUndefined();
  expect(rpc).not.toHaveBeenCalled();
  const reply = await holidays(client,config,job,auth,msg,lookup);
  expect(JSON.stringify(rpc.mock.calls)).not.toContain("Werktage");
  const sealed = storeContext(config,job.binding,job.event_key,auth,reply!.refs!);
  expect(sealed).not.toContain("Werktage");
  const context = {source:job.event_key,sealed};
  expect(readContext(config,job.binding,{...auth,actor:"foreign"},context)).toBeUndefined();
  const place = readContext(config,job.binding,auth,context)!.holidayPlace!;
  const source = {job:43,claim:"next"};
  const result = await pendingBreak(client,source,place,null);
  expect(result?.original?.text).toContain("Zwei freie Werktage am Stück");
  expect(result?.original?.text).not.toContain("example.org");
  expect(result?.original?.at).toBe(job.received_at);
  expect(await pendingBreak(client,source,place,job.binding)).toBeUndefined();
  rpc.mockResolvedValueOnce({data:null});
  expect(await pendingBreak(client,source,place,null)).toBeUndefined();
});
