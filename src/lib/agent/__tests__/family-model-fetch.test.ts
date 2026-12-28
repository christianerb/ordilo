// @vitest-environment node
import { expect, it } from "vitest";
import { measureFamilyCall } from "@/lib/ai/evals/family-model-fetch";

it("returns the unread response while retaining only decision names", async () => {
  const calls: string[] = [];
  const body = { status:"completed",output:[{ type:"function_call",name:"familyRead",arguments:"private" }] };
  const response = await measureFamilyCall(async () => Response.json(body),calls);
  expect(await response.json()).toEqual(body);
  expect(calls).toEqual(["familyRead"]);
});

it("classifies transport, decoding and incomplete upstream responses as errors", async () => {
  for (const send of [
    async () => { throw Error("timeout"); },
    async () => new Response("",{status:429}),
    async () => new Response("{"),
    async () => Response.json({status:"incomplete",output:[]}),
    async () => Response.json({status:"completed",output:[{type:"function_call",name:42}]}),
  ]) {
    const calls: string[] = [];
    await expect(measureFamilyCall(send,calls)).rejects.toThrow("Model unavailable");
    expect(calls).toEqual(["providerError"]);
  }
});

it("measures a structured conversation pass without storing its content",async()=>{
  const calls:string[]=[];
  const body={status:"completed",output:[{type:"message",content:"private"}]};
  const send=async()=>Response.json(body);
  expect(await (await measureFamilyCall(send,calls,true)).json()).toEqual(body);
  expect(calls).toEqual(["interpret"]);
  await expect(measureFamilyCall(send,calls)).rejects.toThrow("Model unavailable");
});
