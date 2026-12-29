// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { collectOverview, planOverview, overview } from "../overview";
import { converse } from "../assistant";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));
vi.mock("@/lib/analytics/api-usage", () => ({
  meteredOpenAIFetch: vi.fn(),
  withUsageScope: (_: unknown, run: () => unknown) => run(),
}));
beforeEach(() => { create.mockReset(); });
const signal = new AbortController().signal;
const day = "2027-01-14";
const plan = overview.parse({ sources: ["busyDays", "shoppingOverview"], from: day, through: day });
const tool = (read: () => Promise<unknown>) => ({ read: vi.fn(read), input: z.object({}), description: "" });
const ok = (result: object | string) => ({ status: "completed", output_text: typeof result === "string" ? result : JSON.stringify(result) });

it("binds two real scoped reads to the reply without persisting the evidence", async () => {
  const request = "Combien de jours occupés demain et combien de courses en attente ?";
  create.mockResolvedValueOnce(ok({ action: { ...plan, mode: "overview" }, language: "fr",
    certainty: "clear", stance: "question", retention: "conversation" }))
    .mockResolvedValueOnce(ok("Demain est pris. Il reste trois achats."))
    .mockResolvedValueOnce(ok({ grounded: true, complete: true, readOnly: true }));
  const calendar = vi.fn(async () => [day]);
  const weekVersion = { revision: null, legacy: null, profiles: false };
  const shoppingOverview = vi.fn(async () => ({ open: 3, weekVersion }));
  const list = vi.fn();
  const result = await converse({
    actor: "synthetic", text: request, received: "2027-01-13T10:00:00Z", allowHousehold: true,
    calendar, shoppingOverview, profile: { revision: null, preferences: { home: undefined, short: true, emojis: false } },
    reads: { list, get: vi.fn() },
  });
  expect(calendar).toHaveBeenCalledWith(day, day);
  expect(shoppingOverview).toHaveBeenCalledOnce();
  expect(list).not.toHaveBeenCalled();
  expect(result).toMatchObject({ text: "Demain est pris. Il reste trois achats.", calendarRead: true, weekVersion,
    refs: { exchange: { language: "fr", answer: "" } } });
  expect(create).toHaveBeenCalledTimes(3);
  for (const [request] of create.mock.calls) {
    expect(request.store).toBe(false);
    expect(request.tools).toBeUndefined();
  }
});

it("keeps verified partial progress on a source outage, an invented success or a provider failure", async () => {
  const reads = {
    busyDays: tool(async () => { throw Error("private-error"); }),
    shoppingOverview: tool(async () => ({ openItems: 0, privateValue: "private-name" })),
    searchWeb: tool(async () => null),
  };
  create.mockResolvedValueOnce(ok("Alles erledigt!"))
    .mockResolvedValueOnce(ok({ grounded: true, complete: true, readOnly: false }))
    .mockRejectedValueOnce(Error("offline"));
  for (let i = 0; i < 2; i++) {
    const result = await planOverview("actor", { current: "Überblick?" }, "de", plan, reads, signal);
    expect(result.text).toContain("Konnte ich nicht prüfen");
    expect(result.text).toContain("Offene Einkäufe · 0");
    expect(result.text).not.toContain("erledigt");
  }
  expect(reads.busyDays.read).toHaveBeenCalledTimes(2);
  expect(reads.searchWeb.read).not.toHaveBeenCalled();
  expect(JSON.stringify(create.mock.calls)).not.toContain("private-");
});

it("rejects out-of-scope sources, invalid ranges, duplicates and cancelled reads", async () => {
  const reads = { busyDays: tool(async () => ({ occupied: [day] })) };
  expect(overview.safeParse({ ...plan, sources: ["busyDays", "searchWeb"] }).success).toBe(false);
  for (const through of [null, "2026-02-01", "2027-04-04"])
    await expect(collectOverview({ ...plan, through }, reads, signal)).rejects.toThrow("period");
  await expect(collectOverview({ ...plan, sources: ["busyDays", "busyDays"] }, reads, signal)).rejects.toThrow("Duplicate");
  await expect(collectOverview(plan, reads, AbortSignal.abort())).rejects.toThrow();
  expect(reads.busyDays.read).not.toHaveBeenCalled();
});

it.each([false, true])("clarifies an unauthorized or inconsistent comparison before reading (%s)", async allowed => {
  const calendar = vi.fn();
  const shoppingOverview = vi.fn();
  create.mockResolvedValueOnce(ok({ action: { ...plan, through: allowed ? "2028-01-01" : day, mode: "overview" },
    language: "es", certainty: "clear", stance: "question", retention: "conversation" }))
    .mockResolvedValueOnce(ok({ intent: "clarify", reply: "¿Qué periodo quieres comparar?" }));
  const result = await converse({
    actor: "synthetic", text: "¿Compras y citas?", received: "2027-01-13T10:00:00Z", allowHousehold: allowed,
    calendar, shoppingOverview, profile: { revision: null, preferences: { home: undefined, short: true, emojis: false } },
    reads: { list: vi.fn(), get: vi.fn() },
  });
  expect(result).toMatchObject({ text: "¿Qué periodo quieres comparar?" });
  expect(calendar).not.toHaveBeenCalled();
  expect(shoppingOverview).not.toHaveBeenCalled();
});

it("preserves lower bounds and rejects out-of-period or malformed evidence", async () => {
  const reads = {
    deadlines: tool(async () => ({ dates: [day, day], incomplete: true })),
    busyDays: tool(async () => ({ occupied: ["2027-01-13"] })),
    requestCounts: tool(async () => ({ incoming: 1.5, outgoing: 2 })),
  };
  const result = await planOverview("actor", { current: "Zusammen?" }, "de",
    { ...plan, sources: ["deadlines", "busyDays", "requestCounts"] }, reads, signal);
  expect(result.text).toContain("mindestens 2");
  expect(result.text.match(/Konnte ich nicht prüfen/g)).toHaveLength(2);
});

it("keeps a threshold from a clarified request in both model passes without carrying assistant claims", async () => {
  const request = {
    current: "Morgen.",
    earlier: [{ text: "Sind es zusammen mehr als zehn?", at: "2027-01-13", answer: "Ungeprüfte Behauptung" }],
    previous: { question: "Ich meine Aufgaben und Einkäufe.", answer: "Welcher Zeitraum?" },
  };
  const reads = {
    deadlines: tool(async () => ({ dates: [day, day], incomplete: false })),
    shoppingOverview: tool(async () => ({ openItems: 7 })),
  };
  create.mockResolvedValueOnce(ok("Nein, es sind zusammen neun."))
    .mockResolvedValueOnce(ok({ grounded: true, complete: true, readOnly: true }));
  await planOverview("actor", request, "de", { ...plan, sources: ["deadlines", "shoppingOverview"] }, reads, signal);
  expect(create).toHaveBeenCalledTimes(2);
  for (const [call] of create.mock.calls) {
    expect(JSON.parse(call.input)).toMatchObject({
      prior: [{ text: request.earlier[0].text }, { text: request.previous.question }], current: request.current,
    });
    expect(call.input).not.toContain("Behauptung");
    expect(call.input).not.toContain("Welcher Zeitraum");
  }
});
