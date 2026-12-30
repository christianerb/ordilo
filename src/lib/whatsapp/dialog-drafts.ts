import "server-only";
import { timingPatch, type DraftTiming } from "@/lib/agent/draft-timing";
import { z } from "zod";
import type { Reply } from "./messages";
import { type revisionPatch } from "@/lib/agent/contracts";
import { cardCopy } from "@/lib/agent/card-copy";
import { draftContent } from "@/lib/agent/task-copy";
import { readContext } from "./context";
import { reply, stale, type DialogTurn } from "./dialog-turn";
import { type Proposals } from "./dialog-proposals";
import { type Thread } from "./dialog-thread";
import { interpretQuotedTask } from "@/lib/agent/quoted-task";

// An open proposal is always checked again after a model round trip.
export function drafts(turn: DialogTurn, cards: Proposals, thread: Thread) {
  const { client, config, job, auth, msg, lease, conversational, propose, buttonHint } = turn;
  const { source, sources, row, context } = thread;
  const { renderProposal } = cards;
  async function revise(patch: z.infer<typeof revisionPatch>) {
    if (sources.length !== 1 || !propose) return stale;
    const { data, error } = await client.rpc("wa_revise", {
      ...source, source_key: sources[0], patch,
    });
    if (error) throw new Error("Revision failed");
    return data ? renderProposal(data) : reply("Ich konnte den Vorschlag nicht ändern. Bitte prüfe ihn noch einmal.");
  }
  async function resumeTaskDraft() {
    if (sources.length !== 1 || msg.context || !propose) return;
    // Re-open only the live proposal through the authorized quote path.
    const sent = await client.from("wa_jobs").select("sent_digest")
      .eq("event_key", sources[0]).eq("binding", job.binding).eq("phase", "sent").maybeSingle();
    if (sent.error || !sent.data?.sent_digest) return;
    const prior = await client.rpc("wa_agent_context", { ...lease, reply_to: sent.data.sent_digest });
    if (prior.error || prior.data?.source !== sources[0]) return;
    return readContext(config, job.binding, auth, prior.data)?.draftTitle;
  }
  const taskDraft = conversational && propose && !msg.fragmentCount &&
    !msg.forwarded && !msg.run && !msg.afterFile && !msg.part && !job.research_parent && sources.length === 1
    ? context?.draftTitle && row?.source === sources[0] ? "current" as const :
      !msg.context && !context?.draftTitle ? "earlier" as const : undefined
    : undefined;
  async function readDraft(language: string, content?: { subject: string | null }, revision?: string): Promise<Reply> {
    // Only generic labels leave this process. Recheck the same proposal
    // after both interpretation and optional translation have finished.
    const { labels } = await cardCopy("task", language, auth.actor);
    const status = (text: string): Reply => ({
      private:true, personalLookup:true, conversational:true, text, memoryRevision:revision,
    });
    if (taskDraft !== "current" || !context?.draftTitle) return status(labels.unknown);
    const check = await client.rpc("wa_revision_sources", source);
    if (check.error || check.data?.length !== 1 || check.data[0] !== sources[0]) return status(labels.unknown);
    if (!content) return status(labels.pending);
    return status(draftContent(msg.text, context.draftTitle, content.subject, labels.content) ?? labels.unknown);
  }
  async function reschedule(timing: DraftTiming, language: string) {
    if (!taskDraft || turn.once || sources.length !== 1 || !propose) return stale;
    let title = context?.draftTitle;
    if (taskDraft === "earlier") {
      if (!timing.resumes || msg.context) return stale;
      title = await resumeTaskDraft();
    }
    if (!title) return stale;
    // The speaker may have decided the proposal while we interpreted the turn.
    const fresh = await client.rpc("wa_revision_sources", source);
    if (fresh.error || fresh.data?.length !== 1 || fresh.data[0] !== sources[0]) return stale;
    const patch = timingPatch(title, timing, language);
    if (!patch) return reply((await cardCopy("task", language, auth.actor)).labels.clarifyTime);
    turn.taskAccess = { language, propose: true };
    return revise(patch);
  }
  async function quotedDraft() {
    // A quoted task must never open unrelated family, calendar or web tools.
    if (msg.context && taskDraft === "current") {
      const result = await interpretQuotedTask(auth.actor, msg.text, job.received_at, context?.draftLanguage);
      turn.once = !!result.once || (result.kind === "answer" && result.retention === "once");
      if (result.kind === "draftContent") return readDraft(result.language, result);
      if (result.kind === "draftStatus") return readDraft(result.language);
      if (result.kind === "draftTiming") return reschedule(result.timing, result.language);
      // A clarification about the proposed edit is safe inline. It carries
      // no previous draft, tools, confirmation or new conversational state.
      if (result.kind === "answer" && !result.offer && !result.draft &&
          (result.retention === "once" || (result.retention === "conversation" && !result.acknowledge)))
        return reply(result.text);
      if (result.kind !== "tasks" || !result.access) return reply(buttonHint);
      turn.taskAccess = result.access;
    }
  }
  return { taskDraft, revise, reschedule, readDraft, quotedDraft };
}
export type Drafts = ReturnType<typeof drafts>;
