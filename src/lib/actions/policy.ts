import { externalTaskWriteSchema, taskWriteSchema } from "@ordilo/action-contract";
import { taskWrites } from "./registry";

export type TaskAccess =
  | { channel: "form" | "chat" }
  | { channel: "whatsapp" | "mcp"; scopes: ReadonlySet<string> };

export function prepareTaskWrite(access: TaskAccess, input: unknown) {
  if (access.channel === "form" || access.channel === "chat") {
    const result = taskWriteSchema.safeParse(input);
    if (!result.success) return { error: "INVALID_INPUT" } as const;
    return { command: result.data, confirmation: access.channel === "chat" } as const;
  }
  if (!("scopes" in access) || (access.channel !== "mcp" && access.channel !== "whatsapp")) {
    return { error: "FORBIDDEN" } as const;
  }
  const result = externalTaskWriteSchema.safeParse(input);
  if (!result.success) return { error: "INVALID_INPUT" } as const;
  if (!taskWrites[result.data.action].external || !access.scopes.has("tasks.propose") ||
      (result.data.action !== "tasks.create" && !access.scopes.has("tasks.read"))) {
    return { error: "FORBIDDEN" } as const;
  }
  return { command: result.data, confirmation: true } as const;
}
