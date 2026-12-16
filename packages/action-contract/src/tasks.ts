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
