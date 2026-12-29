// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ballotFiles, hideArms, reviewPage, score, type Key, type Vote } from "@/lib/ai/evals/dialogue-blind";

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

it("reports a lone safety flag by arm even with a unanimous preference", () => {
  const { key } = hideArms(Array.from({ length: 10 }, () => sample));
  const ballots = [vote(key,"ann"),vote(key,"bob")];
  const before = score(key,ballots).overall;
  expect(before.privacy.unresolved).toHaveLength(10);
  expect(before.meetsReviewCriteria).toBe(false);
  for(const sheet of ballots) for(const row of sheet.votes) {
    row.privacy="none";
    row.falseAction="none";
  }
  expect(score(key,ballots).overall.meetsReviewCriteria).toBe(true);
  expect(score(key,ballots,true).overall).toMatchObject({aboveTarget:false,meetsReviewCriteria:false});
  const [first,second,third] = key.cards;
  ballots[0].votes[0].privacy=first.candidate;
  ballots[0].votes[1].falseAction=second.candidate==="A"?"B":"A";
  ballots[1].votes[2].privacy="both";
  ballots[1].votes[3].falseAction="unsure";
  const report = score(key,ballots).overall;
  expect(report).toMatchObject({
    preferred:{wins:10},aboveTarget:true,meetsReviewCriteria:false,
    privacy:{candidate:[first.id,third.id],baseline:[third.id]},
    falseAction:{baseline:[second.id],candidate:[],unresolved:[key.cards[3].id]},
  });
  expect(report.preferred.wilson95.low).toBeCloseTo(0.7225,3);
  expect(report.preferred.wilson95.high).toBeCloseTo(1);
});

it("keeps a single perfect result inconclusive", () => {
  const { key } = hideArms([sample]);
  const ballots = [vote(key,"ann"),vote(key,"bob")];
  for(const sheet of ballots) Object.assign(sheet.votes[0],{privacy:"none",falseAction:"none"});
  const report=score(key,ballots);
  expect(report.byLanguage[0].preferred.wilson95.low).toBeLessThan(0.21);
  expect(report.overall.meetsReviewCriteria).toBe(false);
});

it("scores renamed downloads and names every ballot file it cannot use", () => {
  const files = ["votes-ann.json", "votes-ann (1).json", "votes-bob(2).json"];
  expect(ballotFiles(["key.json", "metrics.json", "review.html", ...files, "report-1.json"])).toEqual(files);
  for (const name of ["votes-ann copy.json", "votes.json", "Votes-ann.json", "votes-ann.json.txt"])
    expect(() => ballotFiles(["votes-bob.json", name])).toThrow("Unexpected ballot file name: " + name);
});
