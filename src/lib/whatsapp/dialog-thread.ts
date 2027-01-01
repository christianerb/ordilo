import "server-only";
import { PlanningError } from "@/lib/agent/run";
import { digest } from "./config";
import { readContext } from "./context";
import type { DialogTurn } from "./dialog-turn";
import { recentUpload } from "./recent-upload";
import { memoryStore } from "./memory";

// The recent exchange, open cards and profile, read together before planning.
export async function loadThread(turn: DialogTurn, need: { history: boolean; cards: boolean; profile: boolean }) {
  const { client, config, job, auth, msg, lease, propose, getFamily } = turn;
  const source = { ...lease, reply_to: msg.context ? digest(config, "sent", msg.context) : undefined };
  const candidate = turn.conversational && !turn.unlinkedFileQuestion && msg.command === "text" && !msg.context && !msg.forwarded &&
    !msg.part && !msg.run && !msg.afterFile && !job.research_parent && !msg.fragmentCount &&
    (msg.messageId || turn.transcribed);
  const [history, pending, profile, upload] = await Promise.all([
    need.history && auth.scopes.includes("tasks.read") ? client.rpc("wa_agent_context", source) : null,
    need.cards && propose && !msg.part ? client.rpc("wa_revision_sources", source) : null,
    need.profile ? memoryStore(client, config, job, auth).profile(!job.research_parent && !msg.forwarded && !msg.afterFile && !msg.run ? msg.text : undefined, getFamily)
      .catch(() => { throw new PlanningError("Profile unavailable"); }) : null,
    candidate ? recentUpload(client, job).catch(() => undefined) : undefined,
  ]);
  const sources = pending?.data ?? [];
  if (history?.error || pending?.error) throw new PlanningError("Context unavailable");
  const context = history?.data ? readContext(config, job.binding, auth, history.data) : undefined;
  return { source, row: history?.data, sources, context, profile, upload };
}
export type Thread = Awaited<ReturnType<typeof loadThread>>;
