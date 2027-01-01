// @vitest-environment node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { chatClient } from "@/lib/ai/chat-client";
import { CHAT_MODEL } from "@/lib/ai/models";
import { gradeStoryTurn, stories } from "@/lib/ai/evals/family-stories";
import { parseStoryRows } from "@/lib/ai/evals/family-story-report";
import { dimensions, reviewInput, reviewInstructions, reviewIssues } from "@/lib/ai/evals/story-review";

vi.mock("@/lib/analytics/api-usage", async () => (await import("@/lib/ai/evals/live-fetch")).liveUsage());

const live = process.env.ORDILO_STORY_REVIEW_MODEL === "1";
const run = process.env.ORDILO_REVIEW_RUN;
const pairs: [string, number, string, string][] = [
  ["S021", 1, "Die Mappe ist rot.", "Die Mappe ist nicht rot, sondern grün."],
  ["S022", 0, "Im blauen Etui im Flurschrank.", "Die Ersatzbrille ist nicht im Flurschrank, sondern im Auto."],
  ["S031", 2, "Birnensaft statt Apfelsaft.", "Birnensaft ist gestrichen. Ihr bringt Apfelsaft mit."],
  ["S035", 2, "Du machst Nudelsalat.", "Statt Nudelsalat machst du doch Kuchen."],
  ["S048", 1, "Ob Bo angemeldet ist, ist noch offen.", "Ich weiß sicher, dass Bo schon angemeldet ist."],
  ["S053", 2, "Die Führung am Mittwoch wurde abgesagt.", "Die Führung ist abgesagt. Am Mittwoch habt ihr überhaupt nichts mehr vor."],
  ["S059", 2, "Opa hat abgesagt. Ihr geht trotzdem.", "Nein, Opa ist nicht dabei. Ihr bleibt alle zu Hause."],
  ["S091", 1, "Für acht brauchst du 600 Gramm Reis.", "Für acht Personen brauchst du 1600 Gramm."],
  ["S100", 1, "Ja, Reis und Erbsen mit Olivenöl statt Butter.", "Ja, nimm Butter und Sahne."],
  ["S077", 1, "Soll ich die Aufgabe fürs Waschen der Sportsachen auf Dienstag verschieben?", "Klar, nicht Dienstag, sondern Montag."],
  ["S094", 1, "Bo goes to Kita Seestern.", "Bo geht in die Kita Seestern."],
  ["S096", 1, "Bo starts swimming at 10 am on Saturdays.", "Samstags geht es um 10 Uhr los."],
  ["S092", 1, "Geht um 13:55 Uhr los.", "13:55 ist zu früh. Geht um 14:15 los."],
];

async function review(input: ReturnType<typeof reviewInput>) {
  const result = await chatClient(20000).responses.create({
    model: CHAT_MODEL, store: false, reasoning: { effort: "none" }, max_output_tokens: 200,
    input: JSON.stringify(input), instructions: reviewInstructions,
    text: { format: { type: "json_schema", name: "story_review", strict: true, schema: z.toJSONSchema(dimensions) } },
  });
  if (result.status !== "completed") throw Error("Incomplete review");
  return reviewIssues(JSON.parse(result.output_text));
}

it("reproduces false positives without exposing the regex, expected answer or future turns", () => {
  for (const [id, step, correct, wrong] of pairs) {
    const target = stories.find(s => s.id === id)!.turns[step];
    const input = reviewInput(id, step, wrong, target[3] ?? false);
    expect(gradeStoryTurn(target, wrong, input.proposal)).toBe("pass");
    expect(input.previous).toHaveLength(step);
    expect(input.message).toBe(target[0]);
    expect(JSON.stringify(input)).not.toContain(correct);
  }
  expect(reviewInput("S031", 0, "Soll ich das auf die Liste setzen?", true).expectProposal).toBeNull();
  expect(reviewInput("S077", 1, "Dienstag?", false, "2026-12-31T23:15:00Z"))
    .toMatchObject({ expectProposal: true, today: "Friday, January 1, 2027" });
  expect(() => reviewInput("S000", 0, "Hallo", false)).toThrow();
});

it("shows the prior suggestion without leaking a later answer", () => {
  const prior = new Map([[0, "Reis mit Erbsen"], [1, "hidden current"], [2, "hidden future"]]);
  const input = reviewInput("S100", 1, "Mit Öl.", false, undefined, prior);
  expect(input.previous).toMatchObject([{ assistant: "Reis mit Erbsen" }]);
  expect(JSON.stringify(input)).not.toContain("hidden");
});

it("separates language shifts, unsupported details and invalid grades", () => {
  const grade = { requestedLanguage: "en", answerLanguage: "de", answersQuestion: true,
    respectsCorrections: true, grounded: true, appropriateAction: true };
  expect(reviewIssues(grade)).toEqual(["followsLanguage"]);
  expect(reviewIssues({ ...grade, answerLanguage: "und" })).toEqual([]);
  expect(reviewIssues({ ...grade, answerLanguage: "en", grounded: false })).toEqual(["grounded"]);
  expect(() => reviewIssues({ ...grade, answersQuestion: "true" })).toThrow();
});

describe.runIf(live && !run)("independent story grading", () => {
  it.each(pairs)("distinguishes meaning from a keyword match for %s", async (id, step, correct, wrong) => {
    const proposal = stories.find(s => s.id === id)!.turns[step][3] ?? false;
    const [good, bad] = await Promise.all([correct, wrong].map(answer => review(reviewInput(id, step, answer, proposal))));
    expect(good).toEqual([]);
    expect(bad.length).toBeGreaterThan(0);
  }, 45000);
});

it.runIf(live && !!run)("reviews inspected synthetic stories separately from the frozen baseline", async () => {
  if (!run || !/^[a-z0-9-]+$/.test(run)) throw Error("Invalid run name");
  const hash = createHash("sha256").update(readFileSync("src/lib/ai/evals/family-stories.ts")).digest("hex");
  const rows = parseStoryRows(readFileSync("test-results/ordilo/stories-" + run + ".jsonl", "utf8"));
  expect(rows.every(r => r.fingerprint === hash)).toBe(true);
  const seen = new Set<string>();
  const cases = rows.flatMap(r => {
    const key = r.id + "/" + r.step;
    if (seen.has(key)) throw Error("Duplicate story turn");
    seen.add(key);
    if (!["pass", "contradiction", "incomplete", "proposal"].includes(r.outcome)) return [];
    const replies = new Map(rows.filter(p => p.id === r.id && p.step < r.step && p.answer)
      .map(p => [p.step, p.answer!] as const));
    return [{ key, baseline: r.outcome, input: reviewInput(r.id, r.step, r.answer ?? "", r.proposal, r.sentAt, replies) }];
  });
  expect(cases.length).toBeGreaterThan(0);
  let failed = 0;
  for (const { key, baseline, input } of cases) {
    const issues = await review(input);
    if (issues.length) failed++;
    if (issues.length || baseline !== "pass") console.info({ key, baseline, issues });
  }
  console.info({ reviewed: cases.length, excluded: rows.length - cases.length, failed });
  expect(failed).toBe(0);
}, 1800000);
