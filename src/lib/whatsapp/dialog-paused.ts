import "server-only";
import { readContext } from "./context";
import { reply, type DialogTurn } from "./dialog-turn";
import { memoryStore } from "./memory";
import type { Reply } from "./messages";

// A withheld request stays an earlier remark, like a turn before a lookup.
// It is never the exchange a following "yes" could refer to.
export async function paused(turn: DialogTurn, text: string, once?: boolean): Promise<Reply> {
  const { client, config, job, auth, msg, lease } = turn;
  const answer = { ...reply(text), personalLookup: true };
  if (once) return answer;
  try {
    const { remember, recentTurns } = await import("@/lib/agent/conversation");
    const { resumeAfterLookup } = await import("./context");
    const [history, { contextRevision }] = await Promise.all([
      client.rpc("wa_agent_context", lease), memoryStore(client, config, job, auth).profile(),
    ]);
    const data = history.data ?? undefined;
    const prior = data && resumeAfterLookup(config, job.binding, auth, data, job.received_at);
    const refs = remember(msg.text, "", contextRevision);
    Object.assign(refs.exchange, { earlierOnly: true, received: job.received_at,
      earlier: recentTurns(prior, contextRevision, job.received_at) });
    // The pause becomes the latest reply, so point at the open card itself.
    const open = data && readContext(config, job.binding, auth, data);
    return { ...answer, refs: { ...refs, calendarTask: open?.calendarTask,
      calendarSource: open?.calendarSource ?? (open?.calendarDraft && data?.source) } };
  } catch { return answer; }
}
