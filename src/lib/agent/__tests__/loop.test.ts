import { expect, it, vi } from "vitest";
import { MockLanguageModelV3 } from "ai/test";
import { z } from "zod";
import { decide } from "../loop";

const call = (toolName: string, input = {}) => ({
  content: [{ type: "tool-call" as const, toolName, toolCallId: crypto.randomUUID(), input: JSON.stringify(input) }],
  finishReason: { unified: "tool-calls" as const, raw: "tool_calls" },
  usage: {
    inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 1, text: 1, reasoning: 0 },
  }, warnings: [],
});
const read = vi.fn(async () => ({ count: 2 }));
const input = { instructions: "Test", message: "Was steht an?",
  reads: { count: { description: "Zählen", input: z.strictObject({}), read } } };
const run = (...steps: ReturnType<typeof call>[]) =>
  decide(new MockLanguageModelV3({ doGenerate: steps }), input, new AbortController().signal);

it("uses the SDK to read and finish explicitly", async () => {
  await expect(run(call("count"), call("finish", { text: "Zwei sind noch offen." })))
    .resolves.toEqual({ kind: "answer", text: "Zwei sind noch offen." });
  expect(read).toHaveBeenCalledOnce();
});
it("hands only the original request back to the trusted task planner", async () => {
  await expect(run(call("tasks"))).resolves.toEqual({ kind: "tasks" });
  await expect(run(call("tasks", { confirm: true }))).rejects.toThrow();
});
it("never treats exhaustion or an unknown tool as success", async () => {
  await expect(run(...Array.from({ length: 4 }, () => call("count")))).rejects.toThrow();
  await expect(run(call("confirm"))).rejects.toThrow();
  await expect(run(call("finish", { text: " " }))).rejects.toThrow();
});
