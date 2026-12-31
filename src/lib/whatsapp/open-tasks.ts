import "server-only";
import { taskSummarySchema } from "@ordilo/action-contract";
import { conversationalPilot, whatsappPilot } from "@/lib/agent/capabilities";
import { renderList } from "@/lib/agent/replies";
import { channelTaskReads } from "@/lib/channels/tasks";
import type { Config } from "./config";
import { resumeAfterLookup } from "./context";
import { loadTaskAssignees } from "./family";
import type { Access, Backend, LinkedJob } from "./job";
import type { Inbound, Reply } from "./messages";

// The one task command that also works without AI consent.
export async function openTasks(client: Backend, config: Config, job: LinkedJob, auth: Access, msg: Inbound): Promise<Reply> {
  if (!auth.scopes.includes("tasks.read")) return { text: "Bitte erlaube in Ordilo zuerst das Lesen von Aufgaben.", private: false };
  const result = await channelTaskReads(client, {
    binding: job.binding, provider: "whatsapp", digest: job.subject,
  }).list({ status: "open", limit: 8 });
  if (result.error) throw new Error("Read failed");
  const tasks = taskSummarySchema.array().parse(result.tasks);
  if (whatsappPilot(job.binding)) {
    const refs = { visible: tasks, more: !!result.nextOffset, filter: { match: null, from: null, through: null } };
    const assignees = tasks.length
      ? await loadTaskAssignees(client, auth.family, tasks.map(t => t.id))
      : undefined;
    // Keep the task positions usable independently of the earlier thread.
    let interrupted;
    if (conversationalPilot(job.binding, msg.to) && !msg.context && !msg.forwarded &&
        !msg.part && !msg.afterFile && !msg.run && !msg.voice) {
      const row = await client.rpc("wa_agent_context", { job: job.id, claim: job.lease });
      if (!row.error && row.data)
        interrupted = resumeAfterLookup(config, job.binding, auth, row.data, job.received_at);
    }
    return { text: renderList(refs, job.received_at, "compact", assignees), private: true, refs: { ...refs, interrupted } };
  }
  const lines = tasks.map(t => "• " + t.title.replace(/\s+/g, " ").slice(0, 200) +
    (t.due_date ? " · " + t.due_date.split("-").reverse().join(".") : ""));
  if (result.nextOffset) lines.push("Weitere Aufgaben findest du in Ordilo.");
  return { text: lines.join("\n") || "Ihr habt keine offenen Aufgaben.", private: true };
}
