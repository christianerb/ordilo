import { expect, it, vi } from "vitest";
import { conversation, day, received, tomorrow } from "@/lib/ai/evals/agent-dialog";
import { runAgentTurn } from "../run";
import { followUp, hint, type Context } from "../context";
import type { Intent } from "../contracts";

const context = { visible: day, more: false, filter: { match: null, from: tomorrow, through: tomorrow } };
const scopes = ["tasks.read", "tasks.propose"];
const move: Intent = { action: "update", position: 2, purpose: "task", due: conversation[2].due,
  title: null, clearDue: false, match: null, from: null, through: null };
const input = { text: conversation[2].text, received, context, scopes };
const plan = async () => [move];

it("retains the shown order through a priority question and refreshes only the selected task", async () => {
  const list = vi.fn(async () => ({ tasks: [...day].reverse(), nextOffset: null }));
  const get = vi.fn(async () => ({ task: day[1] }));
  const question = await runAgentTurn({ ...input, text: conversation[1].text }, { list, get,
    plan: async () => [{ ...move, action: "clarify", purpose: "priority", position: null }] });
  if (question.kind !== "clarify") throw Error("Expected question");
  const next = await runAgentTurn({ ...input, context: question.refs }, { list, get, plan });
  expect(next).toMatchObject({ kind: "propose", command: { id: conversation[2].target, values: { due_date: move.due } } });
  expect(get).toHaveBeenCalledWith({ id: day[1].id });
  expect(list).not.toHaveBeenCalled();
  expect(hint(question.refs)).toEqual({ count: 2, more: false, from: tomorrow, through: tomorrow, question: "priority" });
});

it("refuses a missing quote or lost read permission before planning", async () => {
  const services = { list: vi.fn(), get: vi.fn(), plan: vi.fn() };
  for (const change of [{ context: undefined }, { scopes: ["tasks.propose"] }]) {
    expect((await runAgentTurn({ ...input, ...change, quoted: true }, services)).kind).toBe("clarify");
  }
  expect(services.plan).not.toHaveBeenCalled();
});

it("inherits a search term without carrying over old dates", () => {
  const filtered: Context = { ...context, filter: { ...context.filter, match: "Schule" } };
  const filter = { ...move, position: null, action: "list" as const, inherit: true, from: "2026-12-21", through: "2026-12-27" };
  expect(followUp(filter, filtered, "Und nächste Woche?", false)?.intent)
    .toMatchObject({ from: filter.from, through: filter.through, match: "Schule" });
});

it("resolves neither a conflicting position nor a date as a selection", () => {
  expect(followUp(move, context, "Die erste auf Freitag", false)).toBeNull();
  expect(followUp({ ...move, position: 0 }, context, "Verschieb das", true)).toBeNull();
  const named = { ...move, position: null, match: "TÜV" };
  expect(followUp(named, context, "TÜV auf den 18. Dezember", false)).toEqual({ intent: named });
  expect(followUp(named, { ...context, visible: [day[0]] }, "TÜV verschieben", true)).toBeNull();
});

it("keeps a pending choice as structured data only", () => {
  const pending = { ...move, position: null };
  expect(followUp({ ...move, action: "clarify" }, { ...context, pending }, "die zweite", false))
    .toEqual({ intent: pending, target: day[1] });
});

it.each([{ match: "Schulformular" }, { from: "2026-12-18" }, { through: "2026-12-16" }])(
  "asks instead of guessing when a position conflicts with %o", async conflict => {
    const get = vi.fn();
    const result = await runAgentTurn(input, { get, list: vi.fn(), plan: async () => [{ ...move, ...conflict }] });
    expect(result.kind).toBe("clarify");
    expect(get).not.toHaveBeenCalled();
  });

it.each([{ match: "TÜV" }, { from: tomorrow, through: tomorrow }])(
  "refreshes a single selected match before reusing a pending request %o", async choice => {
    const refs: Context = { ...context, visible: [{ ...day[0], due_date: null }, day[1]],
      question: "select", pending: { ...move, position: null } };
    const get = vi.fn(async () => ({ task: day[1] }));
    const answer = { ...move, position: null, action: "clarify", due: null, ...choice };
    const result = await runAgentTurn({ ...input, context: refs, text: "Den da" },
      { get, list: vi.fn(), plan: async () => [answer] });
    expect(get).toHaveBeenCalledWith({ id: day[1].id });
    expect(result).toMatchObject({ kind: "propose", command: { id: day[1].id, values: { due_date: move.due } } });
  });

it("revises only a single pending preview and never invents a target", async () => {
  const request = { ...move, purpose: "revision", position: null, due: conversation[3].due };
  const services = { plan: vi.fn(async () => [request]), get: vi.fn(), list: vi.fn() };
  const turn = { ...input, context: undefined, text: conversation[3].text };
  expect(await runAgentTurn({ ...turn, pendingCount: 1 }, services))
    .toEqual({ kind: "revise", patch: { due_date: "2026-12-21" } });
  for (const pendingCount of [0, 2]) {
    expect((await runAgentTurn({ ...turn, pendingCount }, services)).kind).toBe("clarify");
  }
  expect(services.get).not.toHaveBeenCalled();
  expect(services.list).not.toHaveBeenCalled();
});

it("rejects ambiguous, invalid and unauthorized proposal changes", async () => {
  const revision = { ...move, purpose: "revision", position: null };
  for (const requests of [[{ ...revision, match: "other" }], [revision, move],
    [{ ...revision, due: "2026-02-31" }], [{ ...revision, clearDue: true }]]) {
    expect((await runAgentTurn({ ...input, pendingCount: 1 }, { plan: async () => requests, get: vi.fn(), list: vi.fn() })).kind)
      .toBe("clarify");
  }
  expect((await runAgentTurn({ ...input, pendingCount: 1, scopes: ["tasks.read"] },
    { plan: async () => [revision], get: vi.fn(), list: vi.fn() })).kind).toBe("clarify");
});

it("does not widen a dated subset and carries undated filters across owner changes", () => {
  const request: Intent = {...move,action:"list",position:null,inherit:true,due:null,ownership:"mine"};
  const undated: Context = {...context,filter:{match:null,from:null,through:null,dueFilter:"undated"}};
  expect(followUp({...request,dueFilter:"undated"},context,"Ohne Datum davon?",false)).toBeNull();
  expect(followUp({...request,dueFilter:"dated"},undated,"Davon mit Frist?",false)).toBeNull();
  expect(followUp(request,undated,"Meine davon?",false)?.intent).toMatchObject({ownership:"mine",dueFilter:"undated"});
  expect(followUp({...request,dueFilter:"all"},undated,"Alle?",false)?.intent.dueFilter).toBe("all");
  expect(followUp({...request,from:tomorrow},undated,"Ab morgen?",false)?.intent.dueFilter).toBeNull();
});

it("retains count hints for filtering but never exposes an unlisted position", () => {
  const counted = {...context,visible:[],countedTasks:12};
  expect(hint(counted)?.count).toBe(12);
  expect(followUp(move,counted,"Die zweite",false)).toBeNull();
  expect(followUp({...move,action:"list",inherit:true,position:null,ownership:"mine"},counted,"Meine davon?",false)?.intent)
    .toMatchObject({from:tomorrow,through:tomorrow,ownership:"mine"});
});

it("intersects task filters without widening a subset or treating unrelated context as tasks", () => {
  const subset: Intent = { ...move, action: "list", position: null, due: null, subset: true, ownership: "mine" };
  expect(followUp(subset, context, "", false)?.intent).toMatchObject({ from: tomorrow, through: tomorrow, ownership: "mine" });
  expect(followUp(subset, { ...context, visible: [] }, "", false)).toBeNull();
  expect(followUp({ ...subset, dueFilter: "undated" }, context, "", false)).toBeNull();
  expect(followUp({ ...subset, action: "complete" }, context, "", false)).toBeNull();
});

it("keeps an empty selection empty while a new question still refreshes the list", async () => {
  const list = vi.fn(async () => ({ tasks: [], nextOffset: null }));
  const query: Intent = { ...move, action: "list", position: null, due: null };
  const services = { list, get: vi.fn(), plan: async () => [query] };
  const first = await runAgentTurn({ ...input, text: "Offen?" }, services);
  if (first.kind !== "answer") throw Error("Expected list");
  const next = { ...input, text: "Und bei mir?", context: first.refs };
  expect(await runAgentTurn(next, { ...services, plan: async () => [{ ...query, subset: true }] }))
    .toMatchObject({ kind: "answer", text: expect.stringContaining("keine offenen") });
  expect(list).toHaveBeenCalledTimes(1);
  await runAgentTurn(next, services);
  expect(list).toHaveBeenCalledTimes(2);
});

it("counts only previously selected IDs after a positional lookup", async () => {
  const list = vi.fn(async () => ({ tasks: day, nextOffset: null }));
  const query: Intent = { ...move, action: "list", position: null, due: null, subset: true, tone: "count" };
  const result = await runAgentTurn({ ...input, text: "Wie viele davon?",
    context: { visible: [day[1]], more: false, filter: { match: null, from: null, through: null } } },
    { list, get: vi.fn(), plan: async () => [query] });
  expect(result).toMatchObject({ kind: "answer", text: expect.stringContaining("1.") });
  if (result.kind !== "answer") throw Error("Expected count");
  const next = await runAgentTurn({ ...input, text: "Welche?", context: result.refs },
    { list, get: vi.fn(), plan: async () => [{ ...query, tone: "compact" }] });
  expect(next).toMatchObject({ kind: "answer", refs: { visible: [day[1]] } });
});

it("clarifies instead of counting just the first eight of nine tasks", async () => {
  const tasks = Array.from({ length: 9 }, (_, i) => ({ ...day[0], id: "00000000-0000-4000-8000-00000000000" + i }));
  const query: Intent = { ...move, action: "list", position: null, due: null, subset: true, tone: "count" };
  const result = await runAgentTurn({ ...input, text: "Wie viele davon?",
    context: { ...context, visible: tasks.slice(0, 8), more: true } },
    { list: async () => ({ tasks, nextOffset: null }), get: vi.fn(), plan: async () => [query] });
  expect(result.kind).toBe("clarify");
});

it("starts a fresh selection when changing weeks after a scoped count", async () => {
  const from = "2028-05-01";
  const fresh = { ...day[1], due_date: from };
  const query: Intent = { ...move, action: "list", position: null, due: null,
    subset: false, inherit: true, from, through: "2028-05-07" };
  const result = await runAgentTurn({ ...input, text: "Und nächste Woche?",
    context: { ...context, visible: [], selectedTaskIds: [day[0].id], countedTasks: 1 } },
    { list: async () => ({ tasks: [fresh], nextOffset: null }), get: vi.fn(), plan: async () => [query] });
  expect(result).toMatchObject({ kind: "answer", refs: { visible: [fresh] } });
});

it("retains a read-only decision through a second model, including a selection or split", async () => {
  const taskAccess = { language: "ko", propose: false };
  const lookup = { ...input, text: "두 번째 거 어떻게 됐어?", taskAccess, pendingCount: 1,
    context: { ...context, pending: move, question: "select" as const } };
  const get = vi.fn(), list = vi.fn();
  const read = { ...move, action: "list" as const, position: null, due: null };
  for (const requests of [
    [move],
    [{ ...move, action: "clarify" }],
    [{ ...move, purpose: "revision", position: null }],
    [{ ...move, action: "create", title: "Test", position: null }],
    [read, { ...move, action: "complete" }],
    [read, { ...move, action: "clarify", purpose: "clock" }],
  ]) {
    const plan = vi.fn(async () => requests);
    expect(await runAgentTurn(lookup, { get, list, plan })).toMatchObject({ kind: "clarify" });
    expect(plan).toHaveBeenCalledWith(expect.objectContaining({ taskAccess }));
  }
  expect(get).not.toHaveBeenCalled();
  expect(list).not.toHaveBeenCalled();
  list.mockResolvedValue({ tasks: day, nextOffset: null });
  expect(await runAgentTurn(lookup, { get, list, plan: async () => [read] })).toMatchObject({
    kind: "answer", refs: { visible: day },
  });
});

it("resolves ordinal references from the semantic plan in any language", async () => {
  const taskAccess = { language: "ko", propose: true };
  const get = vi.fn(async () => ({ task: day[1] }));
  const result = await runAgentTurn({ ...input, taskAccess, text: "두 번째 건 금요일로 옮겨줘" },
    { plan, list: vi.fn(), get });
  expect(result.kind).toBe("propose");
  expect(get).toHaveBeenCalledWith({ id: day[1].id });
});

it.each([true, false])("intersects an added title filter with the prior search (count only %s)", async counted => {
  const tasks = [{ ...day[0], title: "Garage streichen" }, { ...day[1], title: "Zaun streichen" }];
  const query: Intent = { ...move, action: "list", position: null, due: null,
    subset: true, inherit: true, match: "streichen" };
  const result = await runAgentTurn({ ...input, text: "Was davon muss ich streichen?",
    context: { visible: counted ? [] : [tasks[0]], more: false, countedTasks: counted ? 1 : undefined,
      filter: { match: "Garage", from: null, through: null } } },
    { list: async () => ({ tasks, nextOffset: null }), get: vi.fn(), plan: async () => [query] });
  expect(result).toMatchObject({ kind: "answer", refs: { visible: [tasks[0]], filter: { priorMatches: ["Garage"] } } });
});

it("keeps all title constraints across a week change but releases old IDs and allows replacement", async () => {
  const prior = { ...day[0], title: "Garage streichen", due_date: "2028-04-25" };
  const fresh = [
    { ...day[1], title: "Garage streichen", due_date: "2028-05-02" },
    { ...day[0], id: "00000000-0000-4000-8000-000000000033", title: "Zaun streichen", due_date: "2028-05-03" },
  ];
  const query: Intent = { ...move, action: "list", position: null, due: null, match: "Garage",
    from: "2028-04-24", through: "2028-04-30" };
  const list = vi.fn().mockResolvedValueOnce({ tasks: [prior], nextOffset: null })
    .mockResolvedValueOnce({ tasks: [prior], nextOffset: null }).mockResolvedValue({ tasks: fresh, nextOffset: null });
  const first = await runAgentTurn({ received, scopes, text: "Was steht diese Woche an der Garage an?" },
    { list, get: vi.fn(), plan: async () => [query] });
  if (first.kind !== "answer") throw Error("Expected list");
  const count = await runAgentTurn({ received, scopes, text: "Wie viel davon betrifft Streichen?", context: first.refs },
    { list, get: vi.fn(), plan: async () => [{ ...query, tone: "count", inherit: true, subset: true, match: "streichen" }] });
  expect(count).toMatchObject({ refs: { selectedTaskIds: [prior.id], countedTasks: 1 } });
  if (count.kind !== "answer") throw Error("Expected count");
  for (const [index, match] of [null, "Zaun"].entries()) {
    const next = await runAgentTurn({ received, scopes, context: count.refs,
      text: index ? "Nächste Woche stattdessen der Zaun?" : "Und nächste Woche?" },
      { list, get: vi.fn(), plan: async () => [{ ...query, match, inherit: true, subset: false,
        from: "2028-05-01", through: "2028-05-07" }] });
    expect(next).toMatchObject({ kind: "answer", refs: { visible: [fresh[index]] } });
  }
});
