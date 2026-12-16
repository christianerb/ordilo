import { taskSummarySchema } from "@ordilo/action-contract";
import type { ActionContext } from "../context";
import { taskReads } from "../registry";

function confirmedTasks(ctx: ActionContext) {
  return ctx.client.from("tasks")
    .select("id, title, due_date, status, document_id, assigned_to")
    .eq("family_id", ctx.familyId)
    .eq("confirmed", true);
}

// Internal rows retain the references needed for chat evidence.
export async function listTaskRows(ctx: ActionContext, input: unknown) {
  const filter = taskReads["tasks.list"].input.safeParse(input);
  if (!filter.success) return { error: "INVALID_INPUT" } as const;
  const { status, from, through, offset, limit } = filter.data;
  let query = confirmedTasks(ctx);
  if (status !== "all") query = query.eq("status", status);
  if (from) query = query.gte("due_date", from);
  if (through) query = query.lte("due_date", through);
  const { data, error } = await query
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("id").range(offset, offset + limit);
  if (error || !data) return { error: "READ_FAILED" } as const;
  return { tasks: data.slice(0, limit), nextOffset: data.length > limit ? offset + limit : null };
}

export async function readTasks(ctx: ActionContext, action: keyof typeof taskReads, input: unknown) {
  if (action === "tasks.list") {
    const result = await listTaskRows(ctx, input);
    if (!result.tasks) return result;
    return { tasks: taskSummarySchema.array().parse(result.tasks), nextOffset: result.nextOffset };
  }
  const filter = taskReads["tasks.get"].input.safeParse(input);
  if (!filter.success) return { error: "INVALID_INPUT" } as const;
  const { data, error } = await confirmedTasks(ctx).eq("id", filter.data.id).maybeSingle();
  if (error) return { error: "READ_FAILED" } as const;
  if (!data) return { error: "NOT_FOUND" } as const;
  return { task: taskSummarySchema.parse(data) };
}
