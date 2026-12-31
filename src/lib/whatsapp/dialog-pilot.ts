import "server-only";
import type { Reply } from "./messages";
import { runAgentTurn } from "@/lib/agent/run";
import { calendarEvent } from "@/lib/agent/contracts";
import { researchJob } from "./background";
import { missingTaskTime } from "@/lib/agent/replies";
import { splitCalendarTask } from "@/lib/agent/calendar-request";
import { calendarPrefix } from "./permissions";
import { ordinaryReminder, planTurn } from "@/lib/agent/plan";
import { offerReminder, offerSeries, scheduledBriefing } from "./reminders";
import { reply, stale, type DialogTurn } from "./dialog-turn";
import { proposals } from "./dialog-proposals";
import { loadThread } from "./dialog-thread";
import { drafts } from "./dialog-drafts";
import { fileQuestion } from "./dialog-file-question";
import { previewHistory } from "@/lib/agent/conversation";
import { conversation } from "./dialog-conversation";

// Resolve explicit protocols first, then interpret the turn with the same
// open proposals and profile used to validate the resulting action.
export async function pilot(turn: DialogTurn, replanned = false): Promise<Reply | null> {
  const { client, config, job, auth, msg, conversational, propose, lease, reads, getFamily,
    resolveAssignee, resolveTaskAssignees, unlinkedFileQuestion, control } = turn;
  const cards = proposals(turn);
  const { canProposeCalendar, offerAppointment, prepare, renderProposal, splitRequests } = cards;
  const taskPart = msg.part?.action === "calendar.create" ? undefined : msg.part;
  if (canProposeCalendar && calendarPrefix.test(msg.text)) {
    const both = splitCalendarTask(msg.text, job.received_at);
    if (both) {
      const { parseCalendarCommand } = await import("./calendar-actions");
      const event = calendarEvent.safeParse(parseCalendarCommand(both.eventText, job.received_at));
      if (!event.success || event.data.action !== "create" || !both.task)
        return reply("Bitte schick mir den Termin und die Aufgabe einzeln, jeweils mit dem passenden Tag.");
      return offerAppointment({ ...event.data, task: both.task });
    }
  }
  if (unlinkedFileQuestion) return fileQuestion(turn);
  if (conversational && taskPart?.purpose === "clock") {
    return reply("Woran und wann soll ich dich erinnern? Schreib mir bitte beides zusammen, dann kannst du es bestätigen.");
  }
  if (!job.research_parent && control === "start") {
    return researchJob(client, config, job, msg.to, msg.text, control);
  }
  if (!msg.fragmentCount && conversational && !job.research_parent && !msg.part && !msg.afterFile && !msg.context) {
    const schedule = scheduledBriefing(msg.text, job.received_at);
    if (schedule === null) return reply("Wann soll ich dir den Überblick schicken? Schreib zum Beispiel „Morgenbriefing morgen um 7 Uhr“.");
    if (schedule) return offerReminder(client, config, job, msg.to, schedule);
    const series = await offerSeries(client, config, job, msg, request => ordinaryReminder(auth.actor, request));
    if (series !== undefined) return series;
  }
  const chat = !!job.research_parent || conversational && !msg.part;
  const canBrief = chat && !job.research_parent && !msg.fragmentCount && !msg.forwarded &&
    !msg.context && !msg.run && !msg.afterFile && !unlinkedFileQuestion && auth.scopes.includes("tasks.read");
  const thread = await loadThread(turn, {
    history: !job.research_parent, cards: !job.research_parent, profile: chat && !msg.context,
  });
  const { source, row, sources, context } = thread;
  if (conversational && !msg.part && !job.research_parent && /^(?:bitte )?(?:rückgängig|mach das rückgängig|undo)[.!]?$/iu.test(msg.text)) {
    if (!source.reply_to) return reply("Antworte mit „Rückgängig“ direkt auf meinen ursprünglichen Änderungsvorschlag.");
    if (!propose || !context?.undo || !row) return stale;
    const undo = await client.rpc("wa_undo_update", {
      ...lease, reply_to: source.reply_to, source_key: row.source, prior: context.undo,
    });
    if (undo.error || !undo.data) return reply("Ich konnte die Änderung nicht sicher zurücknehmen. Die Aufgabe bleibt so.");
    const preview = await renderProposal(undo.data);
    return { ...preview, text: "Zurück zum vorherigen Stand? " + preview.text };
  }
  const draft = drafts(turn, cards, thread);
  const quoted = await draft.quotedDraft();
  if (quoted) return quoted;
  const answer = await conversation(turn, cards, thread, draft, { chat, canBrief, replanned });
  if (answer === "replan") return pilot(turn, true);
  function keepSpeaker(result: Reply | null, clarification = false) {
    if (!result || !canBrief || !thread.profile || turn.once || turn.transcribed || msg.command !== "text") return result;
    // A follow-up can correct the user's account even if an ambiguous
    // change to the proposal itself requires another question.
    const followUp = clarification && draft.taskDraft === "current" && context?.interrupted && !result.refs;
    if (followUp) result.refs = { visible: [], more: false, filter: { match: null, from: null, through: null } };
    const refs = result.refs;
    if (refs && (refs.draftTitle || refs.calendarDraft || followUp) && !refs.interrupted && !refs.exchange) {
      refs.interrupted = previewHistory(context?.exchange ?? context?.interrupted,
        thread.profile.contextRevision, job.received_at, msg.text);
    }
    return result;
  }
  if (answer !== undefined) return keepSpeaker(answer);
  const result = await runAgentTurn({
    actor: auth.actor, taskAccess: turn.taskAccess, pendingCount: sources.length, text: msg.text, received: job.received_at,
    context: context?.familyFocus || context?.planFocus || context?.exchange || context?.draftTitle ? undefined : context, quoted: !!msg.context, part: taskPart, scopes: auth.scopes,
  }, {
    plan: input => planTurn(auth.actor, input),
    resolveAssignee,
    resolveTaskAssignees,
    async filterTasks(ids, scope) {
      const query = client.from("tasks").select("id").eq("family_id", auth.family).in("id", ids);
      if (scope === "mine") {
        const family = await getFamily();
        const profiles = family?.graph.members.filter(m => m.linked_user_id === auth.actor);
        if (profiles?.length !== 1) return null;
        query.eq("assigned_to", profiles[0].id);
      } else {
        query.is("assigned_to", null);
      }
      const { data, error } = await query;
      return error || !data ? null : new Set(data.map(row => row.id));
    },
    ...reads,
  });
  switch (result.kind) {
    case "revise": return keepSpeaker(await draft.revise(result.patch));
    case "split":
      if (turn.once) return reply("Bitte frag mich nacheinander, wenn ich mir nichts merken soll.");
      return splitRequests(result.requests);
    case "clarify":
    case "answer": return keepSpeaker({ ...reply(result.text), personalLookup: !result.refs || undefined,
      refs: result.refs }, result.kind === "clarify");
    case "propose":
      if (result.command.action === "tasks.create" && missingTaskTime(msg.text, result.command.values.title)) {
        return reply("Bei der Uhrzeit bin ich unsicher. Wie soll die Aufgabe mit Uhrzeit genau heißen?");
      }
      return keepSpeaker(await prepare(result.command));
    default: return reply(result.text);
  }
}
