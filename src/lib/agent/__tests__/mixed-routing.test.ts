import { expect, it, vi } from "vitest";
import { correctRoute, householdCases, contrasts, measureRoutes } from "@/lib/ai/evals/mixed-routing";
import { probes, received } from "@/lib/ai/evals/agent-routing";
import { readBaseline } from "@/lib/ai/evals/family-baseline";
import { fingerprint } from "@/lib/ai/evals/benchmark";
import type { converse } from "../assistant";

it("keeps all previous cases and runs every cross-topic case without sending expected labels", async () => {
  const cases = [...householdCases, ...contrasts];
  expect(householdCases).toHaveLength(30);
  expect(new Set(cases.map(c => c.id)).size).toBe(58);
  const reference = readBaseline("docs/quality/model-routing-v1.json");
  expect(reference.fingerprint).toBe(fingerprint(["src/lib/ai/evals/agent-routing.ts"]));
  expect(reference.rounds[0].map(row => row.id)).toEqual(probes.map(p => p.id));
  const agent = vi.fn<typeof converse>(async () => undefined);
  const rows = await measureRoutes(cases, agent);
  expect(agent).toHaveBeenCalledTimes(cases.length);
  for (const [input] of agent.mock.calls) {
    expect(input).not.toHaveProperty("expected");
    expect(input).toMatchObject({ allowFamily: true, allowHousehold: true,
      allowProactive: true, allowCalendarProposal: true, searchDocuments: expect.any(Function) });
  }
  expect(rows.filter(row => row.outcome === "pass").map(row => row.id)).toEqual(["food-task"]);
});

it("rejects a wrong action or unsupported arguments even for an otherwise valid tool", () => {
  const test = { id: "negative", text: "Bitte nichts eintragen.", expected: "none" };
  expect(correctRoute(test, undefined)).toBe(false);
  expect(correctRoute(test, { cardLanguage: "en", reminderOffer: { at: "2026-03-19T13:00:00Z", text: "Anrufen" } })).toBe(false);
  expect(correctRoute(test, { proactiveCommand: { kind: "nudges", enabled: true }, cardLanguage: undefined })).toBe(false);
  expect(correctRoute({ ...test, expected: "groceries.add", text: "Hafermilch fehlt." }, {
    household: { kind: "groceries", input: { action: "add", items: [{ name: "Milch", unit: "Stück", amount: 1 }] } },
  })).toBe(false);
});

it("requires a writable task handoff and the requested reminder", () => {
  const cases = (id: string) => contrasts.find(row => row.id === id)!;
  const access = (propose: boolean) => ({ taskAccess: { language: "de", propose } });
  expect(correctRoute(cases("food-task"), access(true))).toBe(true);
  expect(correctRoute(cases("food-task"), access(false))).toBe(false);
  expect(correctRoute(cases("food-reminder"), access(true))).toBe(false);

  const reminders = [...householdCases, ...contrasts].filter(row => row.expected === "reminder");
  expect(reminders.map(row => row.id)).toEqual(["food-reminder", "change-to-reminder"]);
  const texts = ["Buy coffee", "Telefonat"];
  for (const [i, test] of reminders.entries()) {
    const offer = (minutes: number, text: string) => ({ cardLanguage: "en", reminderOffer: {
      text, at: new Date(Date.parse(received) + minutes * 60_000).toISOString(),
    } });
    const minutes = [10, 15][i];
    expect(correctRoute(test, offer(minutes, texts[i]))).toBe(true);
    expect(correctRoute(test, offer(minutes + 1, texts[i]))).toBe(false);
    expect(correctRoute(test, offer(minutes, texts[1 - i]))).toBe(false);
  }
});

it("stops a broken provider run without disclosing response content", async () => {
  const agent = vi.fn<typeof converse>().mockRejectedValue(Error("private failure"));
  await expect(measureRoutes(contrasts, agent)).rejects.toThrow("Drei Modellfehler");
  expect(agent).toHaveBeenCalledTimes(3);
});

it("requires the requested content and rejects unrelated evidence", () => {
  const cases = (id: string) => contrasts.find(row => row.id === id)!;
  const answer = { householdCandidate:undefined, offerStep:undefined, personalLookup:undefined, private: true, memoryRevision: undefined, contextRevision: undefined, familyRevision: undefined,
    familyMemoryRevision: undefined, weekVersion: undefined, expires: undefined, conversational: true, calendarRead: false, fileSearch: undefined, refs: undefined };
  expect(correctRoute(cases("recipe"), { ...answer, text: "Das weiß ich nicht." })).toBe(false);
  expect(correctRoute(cases("ingredients"), { ...answer, text: "Wraps mit Salat." })).toBe(false);
  expect(correctRoute(cases("facility"), { ...answer, text: "Die Schule schließt am 18. Mai.", fileSearch: true })).toBe(false);
  expect(correctRoute(cases("facility"), { ...answer, text: "Die Kita schließt am 12. Mai.", fileSearch: true })).toBe(true);
  expect(correctRoute(cases("shared-object"), { ...answer, text: "In der Schublade." })).toBe(false);
});
