import "server-only";
import { PlanningError } from "./run";

// This call receives only the new message and the proposal language. It
// cannot see the title, run a tool or authorize a write.
export async function interpretQuotedTask(actor: string, text: string, received: string, language?: string) {
  const { runLoop } = await import("@/lib/agent/loop");
  const { masked } = await import("@/lib/agent/conversation");
  const { messageTime } = await import("@/lib/agent/voice");
  const current = masked(text);
  return runLoop(actor, {
    conversation: { current, currentAt: messageTime(received),
      style: "Interpret the reply to a single task proposal. Resolve relative dates using currentAt in Europe/Berlin.",
      pending: true, pendingKind: "task", taskDraft: "current", language, hasPrivateContext: true },
    reads: {}, message: JSON.stringify({ current }), instructions: "Only interpret a quoted task proposal.",
  }).catch(() => { throw new PlanningError("Draft unavailable"); });
}
