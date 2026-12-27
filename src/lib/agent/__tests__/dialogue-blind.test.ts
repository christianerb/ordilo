// @vitest-environment node
import { describe, expect, it } from "vitest";
import { hideArms, reviewPage, score, type Key, type Vote } from "@/lib/ai/evals/dialogue-blind";

const sample = {
  language: "vi",
  questions: ["Lúc nào?"],
  baseline: ["Chưa rõ."],
  candidate: ["Chưa chốt giờ."],
};
const vote = (key: Key, reviewer: string): Vote => ({
  run: key.run,
  reviewer,
  votes: key.cards.map(({ id, candidate }) => ({
    id,
    preferred: candidate,
    flow: "tie",
    empathy: "neither",
    accuracy: candidate,
  })),
});
describe("blind multilingual comparisons", () => {
  it("pairs labels with the same conversation and keeps reviewer material blind", () => {
    const { key, ballot } = hideArms([
      sample,
      { ...sample, language: "fr", candidate: ["</script><img src=x>"] },
    ]);
    for (const sheet of ballot.sheets) {
      const truth = key.cards.find((c) => c.id === sheet.id)!;
      expect(sheet.turns[0][truth.candidate === "A" ? "B" : "A"]).toBe(sample.baseline[0]);
    }
    const page = reviewPage(ballot);
    expect(page).not.toContain("candidate");
    expect(page).not.toContain("baseline");
    expect(page).not.toContain("<img");
    expect(page.match(/<\/script>/g)).toHaveLength(1);
    expect(page).not.toContain("innerHTML");
    expect(page).toContain("default-src 'none'");
    expect(() => hideArms([{ ...sample, candidate: [] }])).toThrow();
  });
  it("counts scenarios and requires a strict majority even when there are two reviewers", () => {
    const { key } = hideArms(Array.from({ length: 10 }, () => sample));
    const a = vote(key, "ann"),
      b = vote(key, "bob");
    b.votes.slice(7).forEach((entry) => {
      entry.preferred = "neither";
    });
    const report = score(key, [a, b]);
    expect(report.overall.preferred).toMatchObject({ rate: 0.7, wins: 7, noMajority: 3 });
    expect(report.overall.aboveTarget).toBe(false);
    expect(report.overall.flow.wins).toBe(0);
    expect(report.byLanguage[0].accuracy.wins).toBe(10);
    expect(score(key, [a, b, vote(key, "car")]).overall.aboveTarget).toBe(true);
  });
  it("keeps invalid and unreviewed cases in the denominator", () => {
    const { key } = hideArms([sample, { ...sample, baseline: [null] }, sample]);
    const a = vote(key, "a1"),
      b = vote(key, "a2");
    b.votes.pop();
    expect(score(key, [a, b]).overall).toMatchObject({
      incomplete: 1,
      invalid: 1,
      aboveTarget: false,
      preferred: { wins: 1, rate: 1 / 3 },
    });
  });
  it("rejects foreign runs, invalid fields, duplicate votes and duplicate reviewers", () => {
    const { key } = hideArms([sample]);
    const a = vote(key, "a1");
    expect(() => score(key, [a, a])).toThrow();
    expect(() => score(key, [{ ...a, votes: a.votes.concat(a.votes) }])).toThrow();
    expect(() => score(key, [{ ...a, votes: [{ ...a.votes[0], flow: "good" }] }])).toThrow();
    expect(() => score(key, [{ ...a, run: crypto.randomUUID() }])).toThrow();
    expect(() => score(key, [{ ...a, votes: [{ ...a.votes[0], id: crypto.randomUUID() }] }])).toThrow();
  });
});

it("pairs different open topics across the complete language sample without exposing the guides to the agent",async()=>{
  const {range}=await import("@/lib/ai/evals/dialogue-range");
  const {scripts}=await import("@/lib/ai/evals/dialogue-scripts");
  expect(range.map(r=>r.language)).toEqual(scripts.map(s=>s.language));
  expect(new Set(range.map(r=>r.questions[0])).size).toBe(32);
  const sessions=range.map(({language,guide,questions})=>{
    expect(questions).toHaveLength(5);
    expect(questions.every(q=>q.trim() && !q.includes(guide))).toBe(true);
    return {language,guide,questions,candidate:questions,baseline:questions};
  });
  const {key,ballot}=hideArms(sessions);
  const page=reviewPage(ballot);
  for(const sample of range){
    expect(page).toContain(sample.guide.slice(0,12));
    expect(JSON.stringify(key)).not.toContain(sample.guide);
  }
});
