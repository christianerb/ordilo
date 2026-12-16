import { expect, it, vi } from "vitest";
import { day, received, tomorrow } from "@/lib/ai/evals/agent-dialog";
import { runAgentTurn, PlanningError } from "../run";

const input = { received, text: "Was steht morgen an?", scopes: ["tasks.read", "tasks.propose"] };
const task = { action: "list", from: tomorrow, through: tomorrow, match: null, title: null, due: null, clearDue: false };

it.each([["Danke!", "Gerne"], ["Erinnere mich um zwölf", "Uhrzeit"], ["Hi", "Hi"]])("handles %s locally", async (text, expected) => {
  const plan = vi.fn();
  expect(await runAgentTurn({ ...input, text }, { plan, list: vi.fn(), get: vi.fn() }))
    .toMatchObject({ kind: "answer", text: expect.stringContaining(expected) });
  expect(plan).not.toHaveBeenCalled();
});

it.each(["why", "priority", "unsupported", "clock"])("cannot turn %s into a write", async purpose => {
  const list = vi.fn();
  const result = await runAgentTurn(input, { list, get: vi.fn(),
    plan: async () => [{ ...task, purpose, action: "create", title: "Test" }] });
  expect(result.kind).toBe(purpose === "priority" ? "clarify" : "answer");
  expect(list).not.toHaveBeenCalled();
});

it("counts only visible facts for a complete day", async () => {
  const plan = async () => [task];
  const services = { plan, get: vi.fn(), list: async () => ({ tasks: day, nextOffset: null }) };
  expect(await runAgentTurn(input, services)).toMatchObject({
    text: "Morgen stehen 2 Aufgaben an:\n1. Schulformular ausfüllen\n2. TÜV buchen",
  });
  expect(await runAgentTurn(input, { ...services, list: async () => ({ tasks: [], nextOffset: null }) }))
    .toMatchObject({ text: "Morgen ist nichts offen." });
});

it("abandons a late plan without starting any reads", async () => {
  vi.useFakeTimers();
  try {
    const list = vi.fn();
    const result = runAgentTurn(input, { list, get: vi.fn(),
      plan: () => new Promise(resolve => setTimeout(() => resolve([task]), 21_000)) });
    const check = expect(result).rejects.toBeInstanceOf(PlanningError);
    await vi.advanceTimersByTimeAsync(22_000);
    await check;
    expect(list).not.toHaveBeenCalled();
  } finally { vi.useRealTimers(); }
});

it("keeps other wishes alongside a timed reminder", async () => {
  const plan = vi.fn(async () => [{ ...task, purpose: "clock", action: "clarify" }, task]);
  const result = await runAgentTurn({ ...input, text: "Erinnere mich um zwölf und zeig mir die Aufgaben." },
    { plan, list: vi.fn(), get: vi.fn() });
  expect(plan).toHaveBeenCalledOnce();
  expect(result.kind).toBe("split");
});
