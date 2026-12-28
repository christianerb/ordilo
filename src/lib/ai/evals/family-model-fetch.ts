import { z } from "zod";

const responseSchema = z.object({
  status: z.literal("completed"),
  output: z.array(z.object({
    type: z.string(),
    name: z.string().regex(/^[a-zA-Z]{1,40}$/).optional(),
  })).min(1),
});

// Keep provider payloads, errors and credentials out of benchmark traces.
export async function measureFamilyCall(send: () => Promise<Response>, decisions: string[], interpretation = false) {
  try {
    const response = await send();
    if (!response.ok) throw Error();
    const body = responseSchema.parse(await response.clone().json());
    if (interpretation) {
      if (!body.output.some(item => item.type === "message")) throw Error();
      decisions.push("interpret");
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
