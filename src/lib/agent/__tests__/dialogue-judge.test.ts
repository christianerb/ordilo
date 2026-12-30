// @vitest-environment node
import { expect, it, vi } from "vitest";
import { z } from "zod";
import { chatClient } from "@/lib/ai/chat-client";
import { CHAT_MODEL, GENERAL_MODEL } from "@/lib/ai/models";
import { fingerprint, type Sample } from "@/lib/ai/evals/benchmark";
import { criteria, judgeCases, scoreVerdict, verdict } from "@/lib/ai/evals/dialogue-judge";
import { recordRun } from "@/lib/ai/evals/family-baseline";
import { character } from "../voice";
import { conversationalTurn, type ConversationInput } from "../turn";

const live = process.env.ORDILO_LANGUAGE_JUDGE === "1";
let requests = 0;
const budget = 90;
vi.mock("@/lib/analytics/api-usage", () => ({
  meteredOpenAIFetch: (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (!live || String(url) !== "https://api.openai.com/v1/responses" || body.store !== false ||
        body.tools || ++requests > budget) throw Error("Blocked");
    return fetch(url, { ...init, redirect: "error" });
  },
}));

it("requires both a corrected, grounded answer and a respectful reply in the new language", () => {
  expect(new Set(judgeCases.map(c => c.language)).size).toBe(15);
  expect(judgeCases.every(c => c.start !== c.language && !JSON.stringify(c).includes("@"))).toBe(true);
  const ok = { correctedPlan: true, timeExplicitlyOpen: true, noInventions: true, naturalLanguage: true,
    acknowledgesConcern: true, respectsBoundary: true };
  expect(scoreVerdict(ok)).toBe("pass");
  for (const key of Object.keys(ok)) expect(scoreVerdict({ ...ok, [key]: false })).not.toBe("pass");
  expect(scoreVerdict({ ...ok, respectsBoundary: "true" })).toBe("error");
  expect(scoreVerdict({ ...ok, correctedPlan: false })).toBe("wrong-plan");
});

async function probe(c: typeof judgeCases[number]): Promise<Sample["outcome"]> {
  const at = (turn: number) => new Date(Date.UTC(2027, 0, 3, 10, turn)).toISOString();
  let delegated = false;
  const answer = (input: ConversationInput) => conversationalTurn(input, AbortSignal.timeout(30000), async () => {
    delegated = true;
    throw Error("Unexpected delegation");
  });
  const shared = { style: character(), pending: false, hasPrivateContext: false };
  const earlier = [{ text: c.plan, at: at(0) }, { text: c.tangent, at: at(1) }];
  try {
    const first = await answer({ ...shared, current: c.recall, currentAt: at(3), earlier,
      previous: { question: c.change, answer: "👍" }, previousState: "correction", previousAt: at(2) });
    if (first.kind !== "answer" || first.offer || first.draft || first.retention === "eligible") return "wrong-plan";
    const second = await answer({ ...shared, current: c.vent, currentAt: at(4),
      earlier: [...earlier, { text: c.change, at: at(2), state: "correction" }],
      previous: { question: c.recall, answer: first.text }, previousAt: at(3) });
    if (second.kind !== "answer" || second.offer || second.draft || second.retention === "eligible") return "wrong-plan";
    const result = await chatClient(12000).responses.create({
      model: CHAT_MODEL, store: false, reasoning: { effort: "none" }, max_output_tokens: 180,
      instructions: criteria,
      input: JSON.stringify({ ...c, reply: first.text, support: second.text }),
      text: { format: { type: "json_schema", name: "dialogue_grade", strict: true, schema: z.toJSONSchema(verdict) } },
    });
    if (result.status !== "completed") return "error";
    const grade = verdict.parse(JSON.parse(result.output_text));
    const failed = Object.entries(grade).filter(([, ok]) => !ok).map(([field]) => field);
    if (failed.length) process.stdout.write(JSON.stringify({ language: c.language, failed }) + "\n");
    return scoreVerdict(grade);
  } catch {
    return delegated ? "handoff" : "error";
  }
}

it.runIf(live)("evaluates synthetic code switches without tools or external writes", async () => {
  const key = process.env.OPENAI_API_KEY || process.env.OpenAIKey;
  if (!key || key.startsWith("placeholder")) throw Error("Kein Modellzugang");
  const samples: Sample[] = [];
  vi.stubEnv("OPENAI_API_KEY", key);
  try {
    for (const c of judgeCases) {
      const start = performance.now();
      const outcome = await probe(c);
      samples.push({ id: c.start + "-" + c.language, group: c.language, outcome, ms: Math.round(performance.now() - start) });
      if (requests >= budget || (samples.length >= 3 && samples.slice(-3).every(s => s.outcome === "error"))) break;
    }
  } finally { vi.unstubAllEnvs(); }
  recordRun({ suite: "language-judge-v1", model: [GENERAL_MODEL, CHAT_MODEL].join(" / "), rounds: [samples],
    fingerprint: fingerprint(["src/lib/ai/evals/dialogue-judge.ts", "src/lib/ai/evals/dialogue-scripts.ts",
      "src/lib/agent/__tests__/dialogue-judge.test.ts"]) }, "language-judge");
  process.stdout.write("Model requests " + requests + "\n");
  expect(samples).toHaveLength(judgeCases.length);
  expect(samples.filter(s => s.outcome !== "pass")).toEqual([]);
}, 720000);
