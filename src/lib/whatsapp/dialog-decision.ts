import "server-only";
import { z } from "zod";
import { taskSummarySchema } from "@ordilo/action-contract";
import { cardCopy } from "@/lib/agent/card-copy";
import { savedText } from "@/lib/agent/task-copy";
import { digest, equals } from "./config";
import { readContext } from "./context";
import { reply, stale, type DialogTurn } from "./dialog-turn";
import { memoryStore } from "./memory";
import type { Reply } from "./messages";
import { calendarWrites } from "./permissions";

// A tap on a signed task card. No model is involved.
export async function decideTask(turn: DialogTurn): Promise<Reply> {
  const { client, config, job, auth, msg, reads, enabled, lease, propose, button } = turn;
  const match = /^(confirm|reject):([a-f0-9]{64})(?::([A-Za-z0-9-]{2,30}))?:[a-f0-9]{64}$/.exec(msg.button ?? "");
  if (!match || !msg.context || !propose || !equals(msg.button!, button(match[1], match[2], match[3]))) return stale;
  const { data, error } = await client.rpc("wa_decide", {
    ...lease, source_key: match[2], reply_to: digest(config, "sent", msg.context), decision: match[1],
  });
  if (error) throw new Error("Decision failed");
  // Carry only the sibling card of this exact signed task. Never search
  // backwards or retry a committed decision when context is unavailable.
  let refs: Reply["refs"];
  if ((data?.state === "completed" || data?.state === "rejected") && calendarWrites(job.binding, msg.to, auth.scopes)) {
    try {
      const prior = await client.rpc("wa_agent_context", lease);
      const context = prior.data && !prior.error ? readContext(config, job.binding, auth, prior.data) : undefined;
      if (prior.data && context?.calendarTask === match[2] && (context.calendarDraft || context.calendarSource)) {
        refs = { calendarSource: context.calendarSource ?? prior.data.source,
          visible: [], more: false, filter: { match: null, from: null, through: null } };
      }
    } catch {
      // The task receipt is still valid without a calendar reference.
    }
  }
  const receipt = (text: string): Reply => ({ ...reply(text), refs });
  if (match[3]) {
    // A receipt can reuse verified copy but never initiate a model request.
    const ui = await cardCopy("task", match[3]);
    if (ui.locale !== "de") return receipt(data?.state === "completed" ? ui.labels.saved :
      data?.state === "rejected" ? ui.labels.cancelled : ui.labels.expired);
  }
  if (enabled && data?.state === "completed" && match[1] === "confirm") {
    // The write has committed. A failed read must never trigger another decision.
    const id = z.uuid().safeParse(data.taskId);
    if (id.success && auth.scopes.includes("tasks.read")) {
      const result = await reads.get({ id: id.data }).catch(() => null);
      const task = taskSummarySchema.safeParse(result?.task);
      if (task.success && task.data.id === id.data) {
        const prefs = await memoryStore(client, config, job, auth).preferences();
        if (turn.conversational && task.data.status === "open") {
          // A receipt reflects the committed assignment, never the name from
          // an old proposal. Failure to resolve it cannot replay the write.
          try {
            const consent = await client.rpc("wa_memory_read", lease);
            const family = consent.data && !consent.error ? await turn.getFamily() : undefined;
            if (family && consent.data) {
              const owner = (await turn.resolveTaskAssignees([id.data])).get(id.data);
              if (owner) return { ...receipt(savedText(task.data, job.received_at, prefs, owner)),
                conversational: true, familyRevision: family.revision,
                memoryRevision: consent.data.revision ?? undefined };
            }
          } catch {
            // Keep the generic receipt when profiles are unavailable.
          }
        }
        return receipt(savedText(task.data, job.received_at, prefs));
      }
    }
    return receipt("Alles klar, die Änderung ist gespeichert.");
  }
  if (enabled && data?.state === "rejected") return receipt("Alles klar, dann lassen wir das so.");
  if (data?.state === "completed") return receipt("Gespeichert. Du siehst die Änderung in Ordilo.");
  if (data?.state === "rejected") return receipt("Abgebrochen.");
  return stale;
}
