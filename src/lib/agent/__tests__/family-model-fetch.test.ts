// @vitest-environment node
import { expect, it } from "vitest";
import { measureFamilyCall } from "@/lib/ai/evals/family-model-fetch";

const catalogue = { tools: [{ type: "function", name: "familyRead" }] };
const structured = (name: string) => ({ text: { format: { type: "json_schema", name, strict: true } } });
const message = (text: string) => ({ type: "message", content: [{ type: "output_text", text }] });

it("returns the unread response while retaining only decision names", async () => {
  const calls: string[] = [];
  const body = { status:"completed",output:[{ type:"function_call",name:"familyRead",arguments:"private" }] };
  const response = await measureFamilyCall(async () => Response.json(body),calls,catalogue);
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
    await expect(measureFamilyCall(send,calls,catalogue)).rejects.toThrow("Model unavailable");
    expect(calls).toEqual(["providerError"]);
  }
});

it("measures a structured conversation pass without storing its content",async()=>{
  const calls:string[]=[];
  const body={status:"completed",output:[{type:"message",content:[{type:"output_text",text:"private"}]}]};
  const send=async()=>Response.json(body);
  expect(await (await measureFamilyCall(send,calls,structured("conversation_turn"))).json()).toEqual(body);
  expect(calls).toEqual(["interpret"]);
  await expect(measureFamilyCall(send,calls,catalogue)).rejects.toThrow("Model unavailable");
});

it.each([
  ["reason", { reasoning: { effort: "medium" } }],
  ["reason", { tools: [], text: { format: { type: "text" } } }],
  ["clarify_turn", structured("clarify_turn")],
  ["message_sequence", structured("message_sequence")],
  ["ordilo_plan", structured("ordilo_plan")],
])("accepts only a completed message from the tool-free pass %s", async (name, request) => {
  const calls: string[] = [];
  const send = (body: object) => measureFamilyCall(async () => Response.json(body), calls, request);
  const body = { status: "completed", output: [{ type: "reasoning" }, message("private")] };
  expect(await (await send(body)).json()).toEqual(body);
  expect(calls).toEqual([name]);
  for (const broken of [
    { status: "incomplete", output: [message("half")] },
    { status: "completed", output: [] },
    { status: "completed", output: [message(" ")] },
    { status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "no" }] }] },
    { status: "completed", output: [{ type: "reasoning" }] },
    { status: "completed", output: [message("private"), { type: "function_call", name: "finish" }] },
    { status: "completed", output: [message("private"), { type: "unknown" }] },
  ]) {
    calls.length = 0;
    await expect(send(broken)).rejects.toThrow("Model unavailable");
    expect(calls).toEqual(["providerError"]);
  }
});
