// @vitest-environment node
import { expect, it, vi } from "vitest";
import { householdCases, contrasts, measureRoutes, competingTools } from "@/lib/ai/evals/mixed-routing";
import { converse } from "../assistant";
import { CHAT_MODEL } from "@/lib/ai/models";
import { probes, received, correctPlan } from "@/lib/ai/evals/agent-routing";
import { fingerprint, type Sample } from "@/lib/ai/evals/benchmark";
import { readBaseline, recordRun } from "@/lib/ai/evals/family-baseline";

// Real model, no production usage writes, web tools, family data or messaging transport.
vi.mock("@/lib/analytics/api-usage", () => ({
  withUsageScope: (_scope: unknown, run: () => unknown) => run(),
  meteredOpenAIFetch: (url: string, init: RequestInit) => {
    if (String(url) !== "https://api.openai.com/v1/responses" || JSON.parse(String(init.body)).store !== false)
      throw Error("Unexpected model request");
    return fetch(url, { ...init, redirect: "error" });
  },
}));

it.runIf(process.env.ORDILO_BENCH_MODEL === "1")("measures model decisions on synthetic requests", async () => {
  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.startsWith("placeholder"))
    throw Error("OPENAI_API_KEY fehlt. Es wurden keine Modellanfragen gesendet.");
  const baseline = process.env.ORDILO_MODEL_BASE ? readBaseline(process.env.ORDILO_MODEL_BASE) : undefined;
  const samples: Sample[] = [];
  for (const { id, group, text, expected } of probes) {
    const start = performance.now();
    let outcome: Sample["outcome"] = "error";
    try {
      const result = await converse({
        ...competingTools, text, actor: "synthetic", received, profile: { preferences: { short: undefined, emojis: undefined, home: undefined }, revision: null },
        reads: { list: async () => ({ tasks: [], nextOffset: null }), get: async () => null },
      });
      outcome = correctPlan(expected, result) ? "pass" : "wrong-plan";
    } catch {
      // Never include provider response bodies or credentials in reports.
    }
    samples.push({ id, group, outcome, ms: Math.round(performance.now()-start) });
    if (samples.length >= 3 && samples.slice(-3).every(s => s.outcome === "error"))
      throw Error("Drei Modellfehler in Folge. Kein vollständiger Messlauf.");
  }
  const summary = recordRun({ suite: "model-routing-v1", model: CHAT_MODEL, rounds: [samples],
    fingerprint: fingerprint(["src/lib/ai/evals/agent-routing.ts"]) }, "routing", baseline);
  expect(summary.errors).toBe(0);
  expect(summary.regressions).toEqual([]);
}, 900000);

it.runIf(process.env.ORDILO_BENCH_DIALOG === "1")("measures linked turns using the previous resolved subject", async () => {
  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.startsWith("placeholder")) throw Error("Missing model key");
  const { runConversations } = await import("@/lib/ai/evals/agent-dialogs");
  const samples = await runConversations(input => converse({ ...competingTools, ...input }));
  expect(samples).toHaveLength(16);
  const summary = recordRun({ suite: "model-dialog-v1", model: CHAT_MODEL, rounds: [samples],
    fingerprint: fingerprint(["src/lib/ai/evals/agent-dialogs.ts"]) }, "dialogs",
    process.env.ORDILO_DIALOG_BASE ? readBaseline(process.env.ORDILO_DIALOG_BASE) : undefined);
  expect(summary.errors).toBe(0);
  expect(summary.regressions).toEqual([]);
  if (process.env.ORDILO_MIXED_MODEL === "1") expect(samples.filter(s => s.outcome !== "pass")).toEqual([]);
}, 900000);

// Exercise the real tool catalogue and prompt, without dispatching a decision.
it.runIf(process.env.ORDILO_HOUSEHOLD_MODEL === "1")("routes 30 everyday household messages without writes", async () => {
  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.startsWith("placeholder"))
    throw Error("OPENAI_API_KEY fehlt. Es wurden keine Modellanfragen gesendet.");
  const samples = await measureRoutes(householdCases, converse);
  expect(samples).toHaveLength(30);
  expect(samples.filter(s => s.outcome !== "pass")).toEqual([]);
}, 900000);

it.runIf(process.env.ORDILO_MIXED_MODEL === "1")("checks competing actions and topic changes per case", async () => {
  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.startsWith("placeholder"))
    throw Error("OPENAI_API_KEY fehlt. Es wurden keine Modellanfragen gesendet.");
  const baseline = process.env.ORDILO_MIXED_BASE ? readBaseline(process.env.ORDILO_MIXED_BASE) : undefined;
  const samples = await measureRoutes([...householdCases, ...contrasts], converse);
  const summary = recordRun({ suite: "mixed-routing-v1", model: CHAT_MODEL, rounds: [samples],
    fingerprint: fingerprint(["src/lib/ai/evals/mixed-routing.ts"]) }, "mixed", baseline);
  expect(summary.regressions).toEqual([]);
  expect(samples.filter(s => s.outcome !== "pass")).toEqual([]);
}, 1200000);
