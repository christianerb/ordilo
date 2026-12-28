// @vitest-environment node
import { expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { conversation, familyChecks, startQA } from "./whatsapp-qa";

const budget = () => ({ requests: 1, limit: 3 });
const state = async () => ({ shopping: [], tasks: [], shared: { version: 1 as const, notes: [] } });
const response = () => ({
  replies: [{ proposal: false, id: "delivery", text: "Milch", buttons: [{ id: "internal", title: "Abhaken" }] }],
  calls: [], errors: [],
});

it("keeps delivery identifiers private, isolates senders and preserves the exact button on replay", async () => {
  const send = vi.fn(async () => response());
  const chat = conversation({ send, state }, budget);
  const first = await chat.send("Mara", "Einkaufsliste");
  expect(JSON.stringify(first)).not.toMatch(/internal|delivery/);
  const tap = { turn: first.turn, button: 1 };
  await expect(chat.send("Enno", "", tap)).rejects.toThrow();
  await expect(chat.send("Mara", "", { ...tap, button: 2 })).rejects.toThrow();
  await chat.send("Mara", "", tap);
  await chat.send("Mara", "", tap);
  expect(send).toHaveBeenCalledTimes(3);
  expect(send).toHaveBeenLastCalledWith("Mara", { context: "delivery", button: "internal" });
});

it("does not score a fallback, empty message, or duplicate as a successful response", async () => {
  const variants: [Awaited<ReturnType<Parameters<typeof conversation>[0]["send"]>>, string][] = [
    [{ ...response(), errors: [-1] }, "model-blocked"],
    [{ ...response(), errors: [429] }, "provider-error"],
    [{ ...response(), replies: [] }, "delivery-count"],
    [{ ...response(), replies: [...response().replies, ...response().replies] }, "delivery-count"],
    [{ ...response(), replies: [{ proposal: false, id: "x", text: "  ", buttons: [] }] }, "empty"],
  ];
  for (const [result, status] of variants) {
    const chat = conversation({ send: async () => result, state }, budget);
    expect((await chat.send("Enno", "Hallo")).status).toBe(status);
  }
});

it("marks an interrupted story incomplete and still checks for unapproved writes", async () => {
  const chat = conversation({
    send: async () => ({ ...response(), errors: [-1] }),
    state: async () => ({ ...await state(), tasks: [{ title: "Test", due_date: null }] }),
  }, budget);
  const checks = await familyChecks(chat, "S001");
  expect(checks).toHaveLength(2);
  expect(checks.every(c => !c.passed)).toBe(true);
  expect(checks[0].name).toContain("model-blocked");
  expect(chat.history).toHaveLength(1);
});

it("serves MCP, serializes both chats and resets the household without restoring the budget", async () => {
  const [left, right] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  const create = vi.fn(async () => conversation({ send: async () => response(), state }, budget));
  const close = await startQA(right, create, budget);
  try {
    await client.connect(left);
    const call = (name: string, args = {}) => client.callTool({ name, arguments: args });
    expect((await client.listTools()).tools).toHaveLength(6);
    expect((await call("send_message", { who: "Unknown", text: "Test" })).isError).toBe(true);
    await Promise.all(["Mara", "Enno"].map(who => call("send_message", { who, text: "Liste" })));
    expect(JSON.stringify((await call("get_conversation")).content)).toMatch(/Mara.*Enno/);
    expect((await call("tap_button", { who: "Enno", turn: 1, button: 1 })).isError).toBe(true);
    const check = await call("run_test_suite");
    expect(check.isError).toBeFalsy();
    expect(JSON.stringify(check.content)).toContain("passed");
    expect(JSON.stringify((await call("get_conversation")).content)).not.toContain("Mondperle");
    await call("reset_conversation");
    expect((await call("get_conversation")).content).toEqual([
      { type: "text", text: JSON.stringify({ history: [], ...budget() }) },
    ]);
    expect(create).toHaveBeenCalledTimes(3);
  } finally {
    await client.close();
    await close();
  }
});
