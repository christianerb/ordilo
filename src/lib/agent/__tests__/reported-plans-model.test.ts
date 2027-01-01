// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { conversationalTurn } from "../turn";
import { planTurn } from "../plan";
import { runAgentTurn } from "../run";
import { character } from "../voice";

vi.mock("@/lib/analytics/api-usage", async () => (await import("@/lib/ai/evals/live-fetch")).liveUsage());

function follow(question: string, current: string, pending = false) {
  return conversationalTurn({
    style: character(), current, currentAt: "2027-01-08T11:01:00Z",
    previous: { question, answer: pending ? "" : "👍" }, previousAt: "2027-01-08T11:00:00Z",
    familyTools: true, sharedNotes: true, canAskFamily: true, hasPrivateContext: pending, pending,
    ...(pending && { pendingKind: "task" as const, taskDraft: "current" as const }),
  }, AbortSignal.timeout(30000), async () => { throw Error("Unexpected tool handoff"); });
}

describe.runIf(process.env.ORDILO_REPORTED_PLANS_MODEL === "1")("plans in the current conversation", () => {
  it.each([
    ["Bo geht ab Frühjahr vermutlich zum Fußball, wenn er einen Platz bekommt.", "Ist er da schon angemeldet?", /offen|nicht|unklar|weiß|keine|unbestätigt/iu],
    ["Bo kommt eventuell zum Schwimmen, falls es klappt.", "Hat er schon einen festen Platz?", /offen|nicht|unklar|weiß|keine|unbestätigt|unbekannt/iu],
    ["Rin might start dance in April if a place opens up.", "When is her registration planned?", /not|n['’]t|no |unknown|unclear|only|unspecified|unmentioned|cannot/iu],
    ["Rin might start dance if a place opens up.", "Is she definitely going?", /if|not|n't|uncertain|depends|might|no\b/iu],
    ["Quizá Ava vaya a natación si consigue plaza.", "¿Está apuntada ya?", /no |falta|pendiente|depende|si consigue/iu],
  ] as const)("keeps a condition open across a pronoun in %s", async (report, question, uncertainty) => {
    const result = await follow(report, question);
    expect(result.kind).toBe("answer");
    if (result.kind === "answer") {
      expect(result.text).toMatch(uncertainty);
      expect(result.text).not.toMatch(/(?:ab|im) Frühjahr an(?:zu)?melden|(?:register|sign up) in April[.!]|^in April\b/iu);
      expect(result.text).not.toMatch(/^\s*(?:(?:ja|nein)\b|noch nicht\s*(?:[.,!–—]|$))|\bist (?:noch )?nicht angemeldet\b/iu);
    }
  }, 35000);

  it.each([
    ["Die Lehrerin hat genug Kuchen. Ich mach stattdessen Nudelsalat.", true],
    ["Ändere den Aufgabenvorschlag bitte auf Nudelsalat mitbringen.", false],
  ] as const)("keeps the replacement and never starts a second task for %s", async (text, report) => {
    const result = await follow("Fürs Schulfest backe ich einen Zitronenkuchen.", text, true);
    if (report && result.kind === "answer") {
      expect(result.text).toMatch(/Nudelsalat/iu);
      return;
    }
    if (result.kind !== "tasks" || !result.access?.propose) throw Error("No authorized revision");
    const revision = await runAgentTurn({
      text, received: "2027-01-08T11:01:00Z", pendingCount: 1, taskAccess: result.access,
      scopes: ["tasks.read", "tasks.propose"],
    }, { plan: input => planTurn("synthetic", input), get: vi.fn(), list: vi.fn() });
    expect(revision).toMatchObject({ kind: "revise", patch: { title: expect.stringMatching(/Nudelsalat/iu) } });
    if (revision.kind === "revise") {
      expect(revision.patch.title).not.toMatch(/Kuchen|Lehrerin/iu);
      expect(revision.patch.due_date).toBeUndefined();
    }
  }, 55000);

  it("answers about a confirmed plan without inventing a profile lookup", async () => {
    const result = await follow("Ava hat jetzt den Platz und ist für den Kurs angemeldet.", "Hat es also geklappt?");
    expect(result.kind).toBe("answer");
    if (result.kind === "answer") expect(result.text).toMatch(/\bja\b|geklappt|angemeldet|bestätigt/iu);
  }, 35000);

  it("can give a negative answer when non-registration is explicit", async () => {
    const result = await follow("Ich habe Bo ausdrücklich nicht zum Fußball angemeldet.", "Ist er angemeldet?");
    expect(result.kind).toBe("answer");
    if (result.kind === "answer") expect(result.text).toMatch(/nein|nicht angemeldet/iu);
  }, 35000);

  it("still reads the correct profile for a new direct question", async () => {
    const result = await follow("Rin kommt vielleicht mit.", "Wann hat Ava Geburtstag?");
    expect(result).toMatchObject({ kind: "family", intent: { person: "Ava", field: "birthday" } });
  }, 35000);
});
