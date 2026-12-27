// @vitest-environment node
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { converse } from "../assistant";
import { conversationWindow, earlierUserTurns } from "../conversation";
import { references, type Exchange } from "../contracts";
import { range } from "@/lib/ai/evals/dialogue-range";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));
vi.mock("@/lib/analytics/api-usage", () => ({
  meteredOpenAIFetch: vi.fn(),
  withUsageScope: (_scope: unknown, run: () => unknown) => run(),
}));

const revision = randomUUID();
const actor = randomUUID();
const at = (seconds: number) => new Date(Date.parse("2027-03-17T10:00:00Z") + seconds * 1000).toISOString();
async function send(
  previous: Exchange | undefined, seconds: number, text: string, mode: string, reply: string,
  language = "de", retention = "conversation",
) {
  create.mockResolvedValueOnce({ status: "completed", output_text: JSON.stringify({
    mode, reply, language, retention, certainty: "clear", stance: "statement",
  }) });
  const result = await converse({
    actor, previous, text, received: at(seconds), reads: { list: vi.fn(), get: vi.fn() },
    profile: { revision, preferences: { home: undefined, short: true, emojis: false } },
  });
  return result?.refs && references.parse(result.refs).exchange;
}
const [question, reaction, edit] = range[0].questions;
const original = "1. Der Wecker klingelte. 2. Die Klingel verstummte.";
const lastInput = () => JSON.parse(create.mock.calls.at(-1)![0].input);

it("keeps the text being discussed and the user's reactions in their original order", async () => {
  const draft = await send(undefined, 0, question, "talk", original);
  const first = await send(draft, 30, reaction, "react", "Die Stille am Ende.");
  const second = await send(first, 60, "Me recuerda a casa.", "react", "Muy cerca.", "es");
  await send(second, 90, edit, "talk", "Sie klingelte wieder.");
  expect(lastInput()).toMatchObject({
    language: "es", current: edit,
    earlier: [{ text: question, answer: original }, { text: reaction }],
    previous: { question: "Me recuerda a casa.", answer: "" },
  });
  expect(JSON.stringify(lastInput())).not.toMatch(/Die Stille|Muy cerca/);
});

it("drops the original on expiry, interruption or revision change even if the reaction is fresh", async () => {
  const draft = await send(undefined, 0, question, "talk", original);
  const first = await send(draft, 1790, reaction, "react", "Oh.");
  expect(JSON.stringify(earlierUserTurns(first, revision, at(1795)))).not.toContain(original);
  expect(conversationWindow(first, randomUUID(), at(1795)).recent).toEqual([]);
  await send(first, 1800, edit, "talk", "Welches Ende?");
  expect(JSON.stringify(lastInput())).not.toContain(original);
  expect(lastInput().previous.question).toBe(reaction);
});

it("keeps neither the reaction nor the text for a one-off turn", async () => {
  const draft = await send(undefined, 0, question, "talk", original);
  expect(await send(draft, 1, reaction, "react", "Okay.", "de", "once")).toBeUndefined();
});

it("keeps the active language through an aside and discards the text on a new topic", async () => {
  const draft = await send(undefined, 0, question, "talk", original);
  const reactionTurn = await send(draft, 15, reaction, "react", "Oh.");
  const aside = await send(reactionTurn, 30, "En français désormais, merci.", "acknowledge", "Bien sûr.", "fr");
  const next = await send(aside, 45, "J'ai raté mon train.", "listen", "Quelle galère.", "fr");
  expect(lastInput().language).toBe("fr");
  expect(JSON.stringify(next)).not.toContain(original);
  expect(next?.answer).toBe("Quelle galère.");
});

it("never reattaches an evicted answer to another message with the same timestamp", async () => {
  let history = await send(undefined, 0, question, "talk", original);
  for (let i = 0; i < 6; i++) history = await send(history, 0, reaction, "react", "Oh.");
  await send(history, 1, edit, "talk", "Welches Ende?");
  expect(JSON.stringify(lastInput())).not.toContain(original);
  expect(lastInput().earlier).toHaveLength(5);
});
