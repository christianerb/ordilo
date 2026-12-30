import "server-only";
import { z } from "zod";
import {
  externalTaskWriteSchema, providerSchema, proposalIdSchema, scopesSchema, taskGetSchema, taskListSchema,
} from "@ordilo/action-contract";
import type { createClient } from "@/lib/supabase/admin";

// Adapters must verify provider credentials first. Only pass a keyed digest
// of the authenticated subject, never a request-supplied connection identity.
type Backend = ReturnType<typeof createClient>;
const identity = z.strictObject({ provider: providerSchema, digest: z.string().regex(/^[0-9a-f]{64}$/) });
const registration = identity.extend({
  actor: z.uuid(), family: z.uuid(), scopes: scopesSchema, display_name: z.string().trim().min(1).max(80),
});
export async function stageConnection(client: Backend, verified: z.input<typeof registration>) {
  return client.rpc("stage_channel", registration.parse(verified));
}

const binding = identity.extend({ binding: z.uuid() });
const command = z.union([
  z.strictObject({ action: z.literal("tasks.list"), input: taskListSchema }),
  z.strictObject({ action: z.literal("tasks.get"), input: taskGetSchema }),
  z.strictObject({ action: z.literal("proposal_status"), proposalId: proposalIdSchema }),
  externalTaskWriteSchema,
]);

export async function invokeChannelTask(client: Backend, verified: z.input<typeof binding>, input: unknown, signal?: AbortSignal) {
  const args = command.safeParse(input);
  if (!args.success) return { error: "INVALID_INPUT" };
  const op = args.data;
  const query = client.rpc("channel_tasks", {
    ...binding.parse(verified), operation: op.action,
    input: "input" in op ? op.input : "proposalId" in op ? { id: op.proposalId } : op,
  });
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  return error || !data ? { error: "ACTION_FAILED" } : data;
}

// Capture only the verified identity. Each read still checks the live grant in channel_tasks.
export function channelTaskReads(client: Backend, verified: z.input<typeof binding>, signal?: AbortSignal) {
  const channel = binding.parse(verified);
  return {
    list: (input: z.input<typeof taskListSchema>) => invokeChannelTask(client, channel, { action: "tasks.list", input }, signal),
    get: (input: z.input<typeof taskGetSchema>) => invokeChannelTask(client, channel, { action: "tasks.get", input }, signal),
  };
}
