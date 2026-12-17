import { expect, it, vi } from "vitest";
import { channelTaskReads, invokeChannelTask, stageConnection } from "../tasks";

const id = "660e8400-e29b-41d4-a716-446655440001";
const binding = { binding: id, provider: "mcp", digest: "a".repeat(64) } as const;

it("stages a verified subject without granting access", async () => {
  const rpc = vi.fn();
  await stageConnection({ rpc } as never, {
    actor: id, family: id, provider: "mcp", digest: binding.digest, scopes: ["tasks.read"], display_name: "Test",
  });
  expect(rpc).toHaveBeenCalledWith("stage_channel", expect.objectContaining({ scopes: ["tasks.read"] }));
});

it.each([
  { action: "tasks.create", values: { title: "Test", description: "private" } },
  { action: "tasks.list", input: { familyId: id } },
  { action: "tasks.update", id, values: { status: "done" } },
  { action: "tasks.dismiss", id },
  { action: "confirm", proposalId: "task-v2:" + id },
])("rejects privileged input before dispatch", async input => {
  const rpc = vi.fn();
  expect(await invokeChannelTask({ rpc } as never, binding, input)).toEqual({ error: "INVALID_INPUT" });
  expect(rpc).not.toHaveBeenCalled();
});

it("uses the verified binding and only a scoped status lookup", async () => {
  const rpc = vi.fn().mockResolvedValue({ data: { state: "pending" } });
  await invokeChannelTask({ rpc } as never, binding, { action: "proposal_status", proposalId: "task-v2:" + id });
  expect(rpc).toHaveBeenCalledWith("channel_tasks", { ...binding, operation: "proposal_status", input: { id } });
});

it("binds tools once and checks authorization again on every call", async () => {
  const rpc = vi.fn().mockResolvedValueOnce({ data: { tasks: [] } }).mockResolvedValueOnce({ data: { error: "FORBIDDEN" } });
  const actor = { ...binding };
  const tools = channelTaskReads({ rpc } as never, actor);
  actor.digest = "b".repeat(64);
  expect(await tools.list({ status: "open", limit: 8 })).toEqual({ tasks: [] });
  expect(await tools.get({ id })).toEqual({ error: "FORBIDDEN" });
  expect(rpc.mock.calls.map(c => c[1].digest)).toEqual([binding.digest, binding.digest]);
});
