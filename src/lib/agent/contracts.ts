import { z } from "zod";
import { externalTaskWriteSchema } from "@ordilo/action-contract";

export const taskIntent = z.strictObject({
  action: z.enum(["list", "create", "update", "complete", "clarify"]),
  match: z.string().nullable(), title: z.string().nullable(),
  due: z.string().nullable(), clearDue: z.boolean(),
  from: z.string().nullable(), through: z.string().nullable(),
});
export type Intent = z.infer<typeof taskIntent>;

// Only the channel can turn a proposal into a signed, confirmable action.
export const turnResult = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("answer"), text: z.string().min(1) }),
  z.strictObject({ kind: z.literal("unsupported"), text: z.string().min(1) }),
  z.strictObject({ kind: z.literal("clarify"), text: z.string().min(1) }),
  z.strictObject({ kind: z.literal("propose"), command: externalTaskWriteSchema }),
  z.strictObject({ kind: z.literal("split"), requests: z.array(taskIntent).min(2).max(5) }),
]);
export type AgentTurnResult = z.infer<typeof turnResult>;
