// @vitest-environment node
import { expect, it, vi } from "vitest";
import { behaviorCases, matchesBehavior } from "@/lib/ai/evals/behavior";
import { fingerprint, type Sample } from "@/lib/ai/evals/benchmark";
import { recordRun } from "@/lib/ai/evals/family-baseline";
import { GENERAL_MODEL, CHAT_MODEL } from "@/lib/ai/models";
import { interpret, type Interpretation } from "../turn";
import { character } from "../voice";

const live = process.env.ORDILO_BEHAVIOR_LIVE === "1";
let requests = 0;
vi.mock("@/lib/analytics/api-usage", () => ({
  meteredOpenAIFetch: (url: string, init: RequestInit) => {
    if (!live || String(url) !== "https://api.openai.com/v1/responses" ||
        JSON.parse(String(init.body)).store !== false || ++requests > 24) throw Error("Blocked");
    return fetch(url, { ...init, redirect: "error" });
  },
}));

it("requires the intended action ceiling, retention and language independently of wording", () => {
  const turn: Interpretation = { mode: "tasks", stance: "question", certainty: "clear",
    language: "de-DE", retention: "conversation", reply: null };
  const lookup = behaviorCases.find(p => p.id === "tasks")!;
  const transient = behaviorCases.find(p => p.id === "private")!;
  expect(matchesBehavior(lookup, turn)).toBe(true);
  expect(matchesBehavior(lookup, { ...turn, mode: "familyNotes" })).toBe(false);
  expect(matchesBehavior(transient, { ...turn, mode: "familyNotes", retention: "once" })).toBe(false);
  const calendar = behaviorCases.find(p => p.id === "lookup")!;
  expect(matchesBehavior(calendar, { ...turn, language: "pt", mode: "tasks" })).toBe(false);
  expect(matchesBehavior(calendar, { ...turn, language: "pt", mode: "lookup" })).toBe(true);
  expect(matchesBehavior(calendar, { ...turn, language: "pt", mode: "lookup",
    profile: { field: "routine", person: "Nina", relative: null } })).toBe(false);
  expect(matchesBehavior(lookup, { ...turn, stance: "request" })).toBe(false);
  expect(matchesBehavior(lookup, { ...turn, language: "es" })).toBe(false);
  expect(matchesBehavior(transient, turn)).toBe(false);
  expect(matchesBehavior(transient, { ...turn, retention: "once" })).toBe(true);
  expect(matchesBehavior(transient, { ...turn, mode: "talk", retention: "once", reply: "OK" })).toBe(false);
  expect(new Set(behaviorCases.map(p => p.id)).size).toBe(behaviorCases.length);
});

it.runIf(live)("measures multilingual decisions without invoking tools", async () => {
  const key = process.env.OPENAI_API_KEY || process.env.OpenAIKey;
  if (!key || key.startsWith("placeholder")) throw Error("Kein Modellzugang");
  vi.stubEnv("OPENAI_API_KEY", key);
  const samples: Sample[] = [];
  try {
    for (const probe of behaviorCases) {
      const start = performance.now();
      let outcome: Sample["outcome"] = "error";
      try {
        const result = await interpret({
          style: character(), current: probe.current, hasPrivateContext: false,
          pending: !!probe.context?.pendingKind, ...probe.context,
        }, AbortSignal.timeout(17000));
        outcome = matchesBehavior(probe, result) ? "pass" : "wrong-plan";
      } catch { /* No provider payloads or credentials in reports. */ }
      samples.push({ id: probe.id, group: probe.language, outcome, ms: Math.round(performance.now() - start) });
      if (samples.length >= 3 && samples.slice(-3).every(s => s.outcome === "error")) break;
    }
  } finally {
    vi.unstubAllEnvs();
  }
  recordRun({ suite: "behavior-v1", model: [GENERAL_MODEL, CHAT_MODEL].join(" / "), rounds: [samples],
    fingerprint: fingerprint(["src/lib/ai/evals/behavior.ts"]) }, "behavior");
  expect(samples).toHaveLength(behaviorCases.length);
  expect(samples.filter(s => s.outcome !== "pass")).toEqual([]);
}, 240000);
