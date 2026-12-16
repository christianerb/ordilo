import type { TaskWrite } from "@ordilo/action-contract";
import type { ActionContext } from "../context";

export function taskValues(command: TaskWrite) {
  switch (command.action) {
    case "tasks.create": return { ...command.values, status: "open", confirmed: true, confidence: 1, tags: [] };
    case "tasks.update": return command.values;
    case "tasks.complete": return { status: "done" };
    case "tasks.reopen": return { status: "open" };
    case "tasks.dismiss": return { status: "dismissed" };
  }
}

export async function resolveTaskMember(ctx: ActionContext, name: string) {
  // Treat wildcard characters literally. maybeSingle also rejects ambiguous names.
  const { data, error } = await ctx.client.from("family_members").select("id, name")
    .eq("family_id", ctx.familyId).ilike("name", name.replace(/[\\%_]/g, "\\$&")).maybeSingle();
  // PostgREST also expands an asterisk in ilike patterns.
  return error || data?.name?.toLowerCase() !== name.toLowerCase() ? null : data;
}

export async function findTask(ctx: ActionContext, id: string) {
  const { data, error } = await ctx.client.from("tasks").select("id, title, status")
    .eq("id", id).eq("family_id", ctx.familyId).eq("confirmed", true).maybeSingle();
  return error ? null : data;
}

// Legacy cards already hold a claim in chat_action_executions. V2 writes
// use the same normalized values inside the proposal transaction instead.
export async function applyChatTask(ctx: ActionContext, command: TaskWrite) {
  const table = ctx.client.from("tasks");
  const values = taskValues(command);
  if (command.action === "tasks.create") {
    return table.insert({ ...values, title: command.values.title, family_id: ctx.familyId })
      .select("id, title").single();
  }
  return table.update(values, { count: "exact" })
    .eq("id", command.id).eq("family_id", ctx.familyId).eq("confirmed", true);
}
