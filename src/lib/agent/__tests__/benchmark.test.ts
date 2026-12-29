// @vitest-environment node
import { expect, it } from "vitest";
import { probes } from "@/lib/ai/evals/agent-routing";
import { correctPlan } from "@/lib/ai/evals/agent-routing-score";
import { renderBenchmark, summarize, type Run, type Sample } from "@/lib/ai/evals/benchmark";
import { familyRun, readBaseline } from "@/lib/ai/evals/family-baseline";
import { family100 } from "@/lib/ai/evals/family-100";

const make = (...rounds: Sample["outcome"][][]): Run => ({
  suite: "example", model: null, fingerprint: "a",
  rounds: rounds.map(outcomes => outcomes.map((outcome,i) => ({
    id: String(i+1), group: "test", outcome, ms: i * 10,
  }))),
});

it("flags a regression even when aggregate accuracy is unchanged", () => {
  const before = make(["pass","handoff"]);
  expect(summarize(make(["incomplete","pass"]),before)).toMatchObject({
    regressions: ["1"], improvements: ["2"], pass: 1, previous: { pass: 1 },
  });
});
it("compares pass rates across different repeat counts and detects instability", () => {
  const candidate = make(["pass","pass"],["pass","wrong-plan"],["pass","pass"]);
  expect(summarize(candidate,make(["pass","pass"]))).toMatchObject({
    regressions: ["2"], unstable: ["2"], wrongPlan: 1, p50: 0, p95: 10,
  });
});
it("rejects incompatible versions, incomplete rounds, duplicates or mismatched order", () => {
  const data = make(["pass","pass"]);
  for (const patch of [{ suite: "new" }, { fingerprint: "b" }, { model: "different" },
    { rounds: [[...data.rounds[0]].reverse()] }, { rounds: [] }])
    expect(() => summarize(data,{ ...data,...patch })).toThrow();
  expect(() => summarize(make(["pass"],["pass","pass"]))).toThrow();
  const dup = data.rounds[0][0];
  expect(() => summarize({ ...data, rounds: [[dup,dup]] })).toThrow();
});
it("locks the measured fixture and keeps model handoffs separate", () => {
  const baseline = readBaseline("docs/quality/family-baseline.json");
  expect(baseline.rounds[0].map(s => s.group)).toEqual(family100.map(s => s.group));
  expect(summarize(familyRun(baseline.rounds),baseline)).toMatchObject({
    total: 100, pass: 69, handoff: 28, incomplete: 3, missing: 0, unsafe: 0,
  });
});
it("grades the requested person, relation, action and exact reminder time", () => {
  expect(new Set(probes.map(p => p.id)).size).toBe(40);
  expect(new Set(probes.map(p => p.text)).size).toBe(40);
  for (const { expected } of probes) {
    if (expected === "tasks") {
      expect(correctPlan(expected,undefined)).toBe(true);
      expect(correctPlan(expected,{ taskAccess: { language: "de", propose: true } })).toBe(true);
      expect(correctPlan(expected,{ taskAccess: { language: "de", propose: false } })).toBe(false);
      expect(correctPlan(expected,{})).toBe(false);
    } else if (expected === "reminder") {
      const offer = (at: string) => ({ reminderOffer: { text: "Yoga", at } });
      expect(correctPlan(expected,offer("2026-12-18T11:30:00+01:00"))).toBe(true);
      expect(correctPlan(expected,offer("2026-12-18T11:31:00+01:00"))).toBe(false);
      expect(correctPlan(expected,{ taskAccess: { language: "de", propose: true } })).toBe(false);
    } else {
      expect(correctPlan(expected,{ familyIntent: expected })).toBe(true);
      expect(correctPlan(expected,{ familyIntent: { ...expected, person: "other" } })).toBe(false);
      expect(correctPlan(expected,undefined)).toBe(false);
      expect(correctPlan(expected,{ taskAccess: { language: "de", propose: true } })).toBe(false);
    }
  }
});

it("reports unscored handoffs separately and names lost cases", () => {
  const report = renderBenchmark(make(["handoff","pass"]),make(["pass","handoff"]));
  expect(report).toContain("Rückschritte · 1");
  expect(report).toContain("Verbesserungen · 2");
  expect(report).toContain("| 1 | test | handoff |");
  expect(report).not.toContain("NaN");
});
