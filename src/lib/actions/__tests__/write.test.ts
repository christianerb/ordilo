import { expect, it } from "vitest";
import { prepareTaskWrite } from "../policy";
import { taskValues } from "../tasks/write";

const id = "660e8400-e29b-41d4-a716-446655440001";
const external = { channel: "mcp", scopes: new Set(["tasks.propose"]) } as const;

it("requires a read grant for existing targets and always proposes external writes", () => {
  const update = { action: "tasks.update", id, values: { due_date: null } };
  expect(prepareTaskWrite(external, update)).toEqual({ error: "FORBIDDEN" });
  expect(prepareTaskWrite({ channel: "whatsapp", scopes: new Set(["tasks.read", "tasks.propose"]) }, update))
    .toEqual({ command: update, confirmation: true });
  expect(prepareTaskWrite(external, { action: "tasks.create", values: { title: " TÜV " } }))
    .toMatchObject({ confirmation: true, command: { values: { title: "TÜV" } } });
});

it.each([{ description: "x" }, { assigned_to: "not-a-uuid" }, { confirmed: true }, { due_date: "2026-02-29" }])(
  "rejects invalid external fields", extra => {
    expect(prepareTaskWrite(external, { action: "tasks.create", values: { title: "TÜV", ...extra } }))
      .toEqual({ error: "INVALID_INPUT" });
  },
);

it("accepts a valid assigned_to member UUID on external task writes for partner handoffs", () => {
  expect(prepareTaskWrite(external, { action: "tasks.create", values: { title: "TÜV", assigned_to: id } }))
    .toMatchObject({ confirmation: true, command: { values: { title: "TÜV", assigned_to: id } } });
});

it("distinguishes explicit form submissions from chat proposals", () => {
  const input = { action: "tasks.create", values: { title: "TÜV", recurrence: "yearly" } };
  expect(prepareTaskWrite({ channel: "form" }, input).error).toBe("INVALID_INPUT");
  const valid = { ...input, values: { ...input.values, due_date: "2027-01-01" } };
  expect(prepareTaskWrite({ channel: "chat" }, valid).confirmation).toBe(true);
  expect(prepareTaskWrite({ channel: "form" }, valid).confirmation).toBe(false);
});

it("leaves completion timestamps and recurrence spawning to the DB", () => {
  expect(taskValues({ action: "tasks.complete", id })).toEqual({ status: "done" });
  expect(taskValues({ action: "tasks.reopen", id })).toEqual({ status: "open" });
  expect(taskValues({ action: "tasks.dismiss", id })).toEqual({ status: "dismissed" });
  expect(prepareTaskWrite(external, { action: "tasks.dismiss", id }).error).toBe("INVALID_INPUT");
});
