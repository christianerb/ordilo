// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { timingPatch } from "../draft-timing";
import { resolveTurn, type ConversationInput } from "../turn";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));
const base = { time: "15:30", day: "2027-01-03", halfDayMissing: false, resumes: false };
const input: ConversationInput = { style: "brief", pending: true, pendingKind: "task",
  taskDraft: "current", current: "Mañana mejor a las tres y media de la tarde.", hasPrivateContext: false };
const common = { stance: "correction", language: "es", certainty: "clear", retention: "conversation" };
const signal = new AbortController().signal;
const tools = vi.fn();
beforeEach(() => { create.mockReset(); tools.mockReset(); });

function respond(fields = {}, timing = {}) {
  create.mockResolvedValueOnce({ status: "completed", output_text: JSON.stringify({
    ...common, ...fields, action: { mode: "draftTiming", ...base, ...timing },
  }) });
}

it("plans only the new day and clock without seeing or rewriting the private title", async () => {
  respond();
  const decision = await resolveTurn(input, signal, tools);
  expect(decision).toEqual({ kind: "draftTiming", timing: base, language: "es" });
  expect(timingPatch("Recoger a Sol", base, "es")).toEqual({ title: "Recoger a Sol · 15:30", due_date: base.day });
  expect(JSON.stringify(create.mock.calls[0][0])).not.toContain("Recoger a Sol");
  expect(tools).not.toHaveBeenCalled();
});

it("requires a clear change, an unambiguous draft and explicit resumption after an aside", async () => {
  for (const delta of [{ pending: false }, { pendingKind: "both" as const }, { taskDraft: undefined },
    { taskDraft: "earlier" as const }]) {
    respond();
    await expect(resolveTurn({ ...input, ...delta }, signal, tools)).rejects.toThrow();
  }
  for (const changes of [{ certainty: "ambiguous" }, { stance: "question" }, { stance: "reported" }]) {
    respond(changes);
    await expect(resolveTurn(input, signal, tools)).rejects.toThrow();
  }
  for (const bad of [{ day: null, time: null }, { title: "Another task" }, { time: "25:00" }]) {
    respond({}, bad);
    await expect(resolveTurn(input, signal, tools)).rejects.toThrow();
  }
  respond({ retention: "once" });
  expect(await resolveTurn(input, signal, tools)).toMatchObject({ kind: "answer", retention: "once" });
  respond({}, { resumes: true });
  expect(await resolveTurn({ ...input, taskDraft: "earlier" }, signal, tools)).toMatchObject({ kind: "draftTiming" });
  expect(tools).not.toHaveBeenCalled();
});

it("rejects partial edits when a half-day, range or target cannot be resolved", () => {
  const local = { ...base, time: "03:30", halfDayMissing: true };
  for (const title of ["Paquet", "Paquet 09:00", "Paquet 15:00–15:15", "Bus 17 à 15:00"])
    expect(timingPatch(title, local, "fr")).toBeUndefined();
  expect(timingPatch("Paquet 15:00", local, "fr")).toEqual({ title: "Paquet 15:30", due_date: base.day });
  expect(timingPatch("Paquet", { ...base, time: null }, "fr")).toEqual({ due_date: base.day });
});

it("keeps the previous language for a clock alone and honors an actual language switch", async () => {
  respond({}, { day: null });
  respond();
  const prior = { ...input, language: "ja" };
  expect(await resolveTurn({ ...prior, current: "15:30" }, signal, tools)).toMatchObject({ language: "ja" });
  expect(await resolveTurn(prior, signal, tools)).toMatchObject({ language: "es" });
});
