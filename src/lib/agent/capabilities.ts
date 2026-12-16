import "server-only";
import { z } from "zod";
import { taskReads, taskWrites } from "@/lib/actions/registry";

export function taskCapabilities(grants: readonly string[]) {
  const read = grants.includes(taskReads["tasks.list"].scope);
  const propose = grants.includes("tasks.propose");
  return {
    read,
    create: propose && taskWrites["tasks.create"].external,
    update: read && propose && taskWrites["tasks.update"].external,
    complete: read && propose && taskWrites["tasks.complete"].external,
  };
}

export function whatsappPilot(binding: string) {
  return process.env.ORDILO_AGENT_WHATSAPP === "1" && z.uuid().safeParse(binding).success &&
    !!process.env.ORDILO_AGENT_WHATSAPP_BINDINGS?.split(",").some(id => id.trim() === binding);
}
