import { z } from "zod";

export const taskListSchema = z.strictObject({
  status: z.enum(["open", "done", "all"]).default("open"),
  from: z.iso.date().optional(),
  through: z.iso.date().optional(),
  limit: z.number().int().min(1).max(100).default(30),
  offset: z.number().int().min(0).default(0),
}).refine(q => !q.from || !q.through || q.from <= q.through);

export const taskGetSchema = z.strictObject({ id: z.uuid() });
export const taskSummarySchema = z.object({
  id: z.uuid(),
  title: z.string(),
  status: z.enum(["open", "done", "dismissed"]),
  due_date: z.iso.date().nullable(),
});
export type TaskSummary = z.infer<typeof taskSummarySchema>;

const title = z.string().trim().min(1).max(200);
const due_date = z.iso.date().nullable();
const fields = {
  title, due_date: due_date.optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  assigned_to: z.uuid().nullable().optional(),
  recurrence: z.enum(["none", "weekly", "biweekly", "monthly", "yearly"]).optional(),
};
const target = { id: z.uuid() };
const nonempty = (patch: object) => Object.keys(patch).length > 0;
export const taskWriteSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("tasks.create"),
    values: z.strictObject(fields).refine(v => !v.recurrence || v.recurrence === "none" || !!v.due_date),
  }),
  z.strictObject({
    action: z.literal("tasks.update"), ...target,
    values: z.strictObject({ ...fields, status: z.enum(["open", "done"]) }).partial().refine(nonempty),
  }),
  z.strictObject({ action: z.literal("tasks.complete"), ...target }),
  z.strictObject({ action: z.literal("tasks.reopen"), ...target }),
  z.strictObject({ action: z.literal("tasks.dismiss"), ...target }),
]);
export type TaskWrite = z.infer<typeof taskWriteSchema>;

export const externalTaskWriteSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("tasks.create"),
    values: z.strictObject({ title, due_date: due_date.optional(), assigned_to: z.uuid().nullable().optional() }),
  }),
  z.strictObject({
    action: z.literal("tasks.update"), ...target,
    values: z.strictObject({ title, due_date, assigned_to: z.uuid().nullable() }).partial().refine(nonempty),
  }),
  z.strictObject({ action: z.literal("tasks.complete"), ...target }),
]);

export const proposalIdSchema = z.string().startsWith("task-v2:")
  .transform(id => id.slice("task-v2:".length)).pipe(z.uuid());
export const proposalCreateSchema = z.strictObject({ familyId: z.uuid(), command: taskWriteSchema });
export const proposalReviseSchema = z.strictObject({ command: taskWriteSchema });
export const proposalDecisionSchema = z.strictObject({ decision: z.enum(["confirm", "reject"]) });
export const proposalErrorSchema = z.enum(["INVALID_INPUT", "NOT_FOUND", "CONFLICT", "ACTION_FAILED"]);
export type ProposalError = z.infer<typeof proposalErrorSchema>;

export const proposalResultSchema = z.discriminatedUnion("state", [
  z.strictObject({
    state: z.literal("pending"),
    proposalId: z.string().refine(id => proposalIdSchema.safeParse(id).success),
    expiresAt: z.iso.datetime({ offset: true }),
    action: z.enum(["tasks.create", "tasks.update", "tasks.complete", "tasks.reopen", "tasks.dismiss"]),
    id: z.uuid().nullable(),
    values: z.strictObject({ ...fields, status: taskSummarySchema.shape.status }).partial(),
    before: z.strictObject({
      title: z.string(), due_date, description: z.string().nullable(), assigned_to: z.uuid().nullable(),
      recurrence: z.string(), status: taskSummarySchema.shape.status,
    }).nullable(),
  }),
  z.strictObject({ state: z.literal("completed"), taskId: z.uuid() }),
  z.strictObject({ state: z.enum(["rejected", "expired", "replaced", "conflict"]) }),
]);
export type ProposalResult = z.infer<typeof proposalResultSchema>;

export const taskFormSchema = z.strictObject({
  requestKey: z.uuid(),
  familyId: z.uuid().optional(),
  id: z.uuid().optional(),
  values: z.strictObject({
    ...fields,
    status: taskSummarySchema.shape.status,
    completed_at: z.iso.datetime({ offset: true }).nullable(),
    tags: z.array(z.string().max(200)).max(100),
  }).partial(),
}).refine(form => form.id || form.familyId);
export * from "./connections";
