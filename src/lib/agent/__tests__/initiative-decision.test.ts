// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { assessInitiative, type InitiativeChoice, type InitiativeEvidence } from "../initiative-decision";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));
vi.mock("@/lib/analytics/api-usage", () => ({ withUsageScope: (_scope: unknown, run: () => unknown) => run() }));

const input: InitiativeEvidence = { language: "en", surface: "background", interruptionsAllowed: true,
  occasion: "Friday morning", facts: [{ source: "task", detail: "Consent needed today by noon", day: "2026-05-01" }] };
const choice: InitiativeChoice = { delivery: "now", timing: "notApplicable", need: "unmet", reason: "deadline",
  primary: 0, support: [], beforeNext: true, note: "Consent is due by noon." };
const check = { grounded: true, current: true, useful: true, language: true, privateAndSafe: true,
  correctTiming: true, noActionClaim: true };
const ok = (result: unknown) => ({ status: "completed", output_text: JSON.stringify(result) });
const run = (data = input, guard: () => Promise<boolean> = async () => true) =>
  assessInitiative("actor", data, AbortSignal.timeout(1000), guard);

beforeEach(() => { create.mockReset(); });

it("can never execute a tool and requires authorisation before both stateless calls", async () => {
  const authorize = vi.fn(async () => true);
  create.mockResolvedValueOnce(ok(choice)).mockResolvedValueOnce(ok(check));
  expect(await run(input, authorize)).toEqual(choice);
  expect(authorize).toHaveBeenCalledTimes(2);
  for (const [request] of create.mock.calls) {
    expect(request.store).toBe(false);
    expect(request.tools).toBeUndefined();
    expect(request.text.format.strict).toBe(true);
    expect(request.input).not.toContain("actor");
  }
});

it("resolves citations and keeps uncited facts available to an independent reviewer", async () => {
  const facts: InitiativeEvidence["facts"] = [
    { source: "update", detail: "The meeting moved." }, ...input.facts,
    { source: "context", detail: "Consent is a prerequisite." },
  ];
  create.mockResolvedValueOnce(ok({ ...choice, primary: 1, support: [2] })).mockResolvedValueOnce(ok(check));
  await run({ ...input, facts });
  const review = JSON.parse(create.mock.calls[1][0].input);
  expect(review.proposal).toEqual({ delivery: choice.delivery, note: choice.note });
  expect(review.input.facts).toEqual(facts.map((fact, i) => ({
    ...fact, citation: ["uncited", "primary", "support"][i],
  })));
});

it("stops after withdrawal, with no second model call", async () => {
  const authorize = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  create.mockResolvedValueOnce(ok(choice));
  await expect(run(input, authorize)).rejects.toThrow("no longer authorized");
  expect(create).toHaveBeenCalledTimes(1);
});

it.each(Object.keys(check))("requires an independent positive check for %s", async key => {
  create.mockResolvedValueOnce(ok(choice)).mockResolvedValueOnce(ok({ ...check, [key]: false }));
  await expect(run()).rejects.toThrow("Unverified");
});

it.each([{ beforeNext: false }, { primary: -1 }, { support: [9] }, { note: "https://example.org" },
  { note: "ask@example.org" }, { reason: "none" }, { delivery: "inline" }, { action: "write" }])(
  "blocks invalid or unsafe proposals before review %j", async patch => {
    create.mockResolvedValueOnce(ok({ ...choice, ...patch }));
    await expect(run()).rejects.toThrow();
    expect(create).toHaveBeenCalledTimes(1);
  });

it("will not let the model create permission for urgent messages", async () => {
  create.mockResolvedValueOnce(ok(choice));
  await expect(run({ ...input, interruptionsAllowed: false })).rejects.toThrow("Unusable");
});

it.each(["defer", "silent"])("discards all generated content on %s", async delivery => {
  create.mockResolvedValueOnce(ok({ ...choice, delivery }));
  expect(await run()).toMatchObject({ delivery, note: null, primary: null, support: [] });
  expect(create).toHaveBeenCalledTimes(1);
});
