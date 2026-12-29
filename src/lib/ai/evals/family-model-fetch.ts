import { z } from "zod";

const requestSchema = z.object({
  tools: z.array(z.unknown()).optional(),
  text: z.object({
    format: z.object({ name: z.string().regex(/^[a-zA-Z_]{1,40}$/).optional() }).optional(),
  }).optional(),
});

const responseSchema = z.object({
  status: z.literal("completed"),
  output: z.array(z.object({
    type: z.string(),
    name: z.string().regex(/^[a-zA-Z]{1,40}$/).optional(),
    content: z.unknown().optional(),
  })).min(1),
});

const answerSchema = z.array(z.object({ type: z.string(), text: z.string().optional() }));
function hasText(content: unknown) {
  return answerSchema.parse(content).some(part => part.type === "output_text" && !!part.text?.trim());
}

// A request without tools can only be answered by a message. Structured passes
// are named by their schema, the careful reasoning pass has no format at all.
function toolFreePass(request: unknown) {
  const { tools, text } = requestSchema.parse(request);
  if (tools?.length) return;
  const name = text?.format?.name ?? "reason";
  return name === "conversation_turn" ? "interpret" : name;
}

// Keep provider payloads, errors and credentials out of benchmark traces.
export async function measureFamilyCall(send: () => Promise<Response>, decisions: string[], request: unknown) {
  try {
    const pass = toolFreePass(request);
    const response = await send();
    if (!response.ok) throw Error();
    const body = responseSchema.parse(await response.clone().json());
    if (pass) {
      const messages = body.output.filter(item => item.type === "message");
      if (!messages.some(item => hasText(item.content)) ||
          body.output.some(item => item.type !== "message" && item.type !== "reasoning")) throw Error();
      decisions.push(pass);
      return response;
    }
    const names = body.output.filter(call => call.type === "function_call").map(call => call.name);
    if (!names.length || names.some(name => !name)) throw Error();
    for (const name of names) if (name) decisions.push(name);
    return response;
  } catch {
    decisions.push("providerError");
    throw Error("Model unavailable");
  }
}
