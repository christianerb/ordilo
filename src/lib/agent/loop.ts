import "server-only";
import { ToolLoopAgent, isStepCount, tool, type LanguageModel } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { z } from "zod";
import { CHAT_MODEL } from "@/lib/ai/models";
import { withUsageScope, meteredOpenAIFetch } from "@/lib/analytics/api-usage";

const finish = z.strictObject({
  text: z.string().trim().min(1).max(1500),
});
const handoff = z.strictObject({});
export type ReadTool = {
  description: string;
  input: z.ZodObject;
  read: (args: unknown, signal: AbortSignal) => Promise<unknown>;
};
export type LoopInput = {
  instructions: string;
  message: string;
  reads: Record<string, ReadTool>;
};
export type Decision = { kind: "answer"; text: string } | { kind: "tasks" };

// Only trusted server code registers tools. No user or model input selects
// credentials, an actor, a channel, or a destination for a write.
export async function decide(model: LanguageModel, input: LoopInput, signal: AbortSignal): Promise<Decision> {
  const reads = Object.fromEntries(Object.entries(input.reads).map(([name, spec]) => {
    if (!/^[a-z][A-Za-z0-9_]{0,40}$/.test(name) || ["finish", "tasks"].includes(name)) throw Error("Invalid tool");
    return [name, tool({
      description: spec.description, inputSchema: spec.input,
      execute: async args => {
        signal.throwIfAborted();
        try { return await spec.read(spec.input.parse(args), signal); }
        catch { return { unavailable: true }; }
      },
    })];
  }));
  const agent = new ToolLoopAgent({
    model, instructions: input.instructions, maxRetries: 0, maxOutputTokens: 850,
    providerOptions: { openai: { store: false, reasoningEffort: "low", parallelToolCalls: false } },
    toolChoice: "required",
    stopWhen: [isStepCount(4), ({ steps }) => steps.some(s => s.toolCalls.length !== 1)],
    tools: {
      ...reads,
      finish: tool({ description: "Antwort oder Rückfrage an den Nutzer senden.", inputSchema: finish }),
      tasks: tool({ description: "Aktuelle Nachricht an Ordilos Aufgabenplanung übergeben. Keine Ausführung.", inputSchema: handoff }),
    },
  });
  const result = await agent.generate({ prompt: input.message, abortSignal: signal });
  signal.throwIfAborted();
  const call = result.steps.at(-1)?.toolCalls[0];
  if (result.steps.some(s => s.toolCalls.length !== 1) || !call || call.invalid) throw Error("Ambiguous agent decision");
  if (call.toolName === "tasks") {
    handoff.parse(call.input);
    return { kind: "tasks" };
  }
  if (call.toolName !== "finish") throw Error("Incomplete agent decision");
  return { kind: "answer", ...finish.parse(call.input) };
}

export function runLoop(actor: string, input: LoopInput) {
  const provider = createOpenAI({ fetch: meteredOpenAIFetch });
  return withUsageScope({ userId: actor, operation: "chat" }, () =>
    decide(provider.responses(CHAT_MODEL), input, AbortSignal.timeout(18000)));
}
