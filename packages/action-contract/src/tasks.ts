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
  z.strictObject({ action: z.literal("tasks.create"), values: z.strictObject({ title, due_date: due_date.optional() }) }),
  z.strictObject({
    action: z.literal("tasks.update"), ...target,
    values: z.strictObject({ title, due_date }).partial().refine(nonempty),
  }),
  z.strictObject({ action: z.literal("tasks.complete"), ...target }),
]);
