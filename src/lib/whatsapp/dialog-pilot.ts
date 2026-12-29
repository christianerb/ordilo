import "server-only";
import { briefingRequest, weeklyBriefingRequest } from "@/lib/agent/briefing";
import { calendarEvent } from "@/lib/agent/contracts";
import { splitCalendarTask } from "@/lib/agent/calendar-request";
import { semanticTurnsEnabled } from "@/lib/agent/capabilities";
import { interruptedExchange } from "@/lib/agent/conversation";
import { routineContinuation } from "@/lib/agent/family-local";
import { firstStep, stepRequest } from "@/lib/agent/first-step";
import { ordinaryReminder, planTurn } from "@/lib/agent/plan";
import { quickRequest } from "@/lib/agent/quick";
import { missingTaskTime, timedTaskRequest } from "@/lib/agent/replies";
import { PlanningError, runAgentTurn } from "@/lib/agent/run";
import { draftFollowUp } from "@/lib/agent/task-clock";
import { socialReply, socialTurn } from "@/lib/agent/voice";
import { berlinDay } from "@/lib/berlin-date";
import { researchJob } from "./background";
import { dayBriefing, weekBriefing } from "./dialog-briefings";
import { conversation } from "./dialog-conversation";
import { draftReply, revise } from "./dialog-drafts";
import { fileQuestion } from "./dialog-file-question";
import { clarifyProfile, type UncertainProfile } from "./dialog-profile";
import { proposals, type Proposals } from "./dialog-proposals";
import { loadThread, type Thread } from "./dialog-thread";
import { reply, type DialogTurn } from "./dialog-turn";
import { profilesAllowed } from "./family";
import { memoryStore } from "./memory";
import type { Reply } from "./messages";
import { calendarPrefix } from "./permissions";
import { offerReminder, offerSeries, scheduledBriefing } from "./reminders";

async function offeredStep(turn: DialogTurn, thread: Thread, offered?: string): Promise<Reply | undefined> {
  const { client, config, job, auth, msg, reads, conversational, unlinkedFileQuestion, buttonHint } = turn;
  const { sources, profile } = thread;
  const step = !semanticTurnsEnabled() && conversational && !msg.context && !msg.forwarded && !msg.run && !msg.part &&
    !msg.afterFile && !job.research_parent && !unlinkedFileQuestion && stepRequest(msg.text);
  if (step && (step === "today" || offered)) {
    const now = new Date(job.received_at);
    if (step !== "today") {
      if (sources.length) return reply(buttonHint);
      if (step === "decline") return reply("Alles gut.");
      if (offered !== berlinDay(now)) return reply("Das war noch die Liste von gestern.");
    }
    const currentProfile = profile ?? await memoryStore(client, config, job, auth).profile();
    return { private: true, conversational: true, memoryRevision: currentProfile.personalRevision ?? undefined,
      contextRevision: currentProfile.contextRevision ?? undefined, ...await firstStep(reads, now) };
  }
}

// The planner for task lists, changes and follow-up questions about them.
async function taskTurn(turn: DialogTurn, cards: Proposals, thread: Thread, quick: ReturnType<typeof quickRequest>): Promise<Reply | null> {
  const { client, job, auth, msg, reads, getFamily, resolveAssignee, resolveTaskAssignees } = turn;
  const { sources, context } = thread;
  // The dialog has already offered a sealed appointment.
  const part = msg.part?.action === "calendar.create" ? undefined : msg.part;
  const result = await runAgentTurn({
    actor: auth.actor, taskAccess: turn.taskAccess, pendingCount: sources.length, text: msg.text, received: job.received_at,
    context: context?.familyFocus || context?.planFocus || context?.exchange || context?.draftTitle ? undefined : context, quoted: !!msg.context, part, scopes: auth.scopes,
  }, {
    plan: async input => quick?.kind === "direct" ? [quick.intent] : planTurn(auth.actor, input, quick?.kind === "planCreate"),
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
    case "revise": return revise(turn, cards, thread, result.patch);
    case "split":
      if (turn.once) return reply("Bitte frag mich nacheinander, wenn ich mir nichts merken soll.");
      return cards.splitRequests(result.requests);
    case "clarify":
    case "answer": return { ...reply(result.text), refs: result.refs };
    case "propose":
      if (result.command.action === "tasks.create" && missingTaskTime(msg.text, result.command.values.title)) {
        return reply("Bei der Uhrzeit bin ich unsicher. Wie soll die Aufgabe mit Uhrzeit genau heißen?");
      }
      return cards.prepare(result.command);
    default: return reply(result.text);
  }
}

// Exact requests and answers to open cards come first. The model reads
// everything else, and the task planner takes what it hands over.
export async function pilot(turn: DialogTurn, uncertainProfile?: UncertainProfile, replanned = false): Promise<Reply | null> {
  const { client, config, job, auth, msg, conversational, control, shortAck, buttonHint } = turn;
  const cards = proposals(turn);
  if (cards.canProposeCalendar && calendarPrefix.test(msg.text)) {
    const both = splitCalendarTask(msg.text, job.received_at);
    if (both) {
      const { parseCalendarCommand } = await import("./calendar-actions");
      const event = calendarEvent.safeParse(parseCalendarCommand(both.eventText, job.received_at));
      if (!event.success || event.data.action !== "create" || !both.task)
        return reply("Bitte schick mir den Termin und die Aufgabe einzeln, jeweils mit dem passenden Tag.");
      return cards.offerAppointment({ ...event.data, task: both.task });
    }
  }
  if (uncertainProfile) return clarifyProfile(turn, uncertainProfile);
  if (turn.unlinkedFileQuestion) return fileQuestion(turn);
  if (conversational && msg.part && "purpose" in msg.part && msg.part.purpose === "clock") {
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
  const legacyPlanner = !semanticTurnsEnabled();
  const quick = legacyPlanner && !msg.fragmentCount && conversational && !msg.part && !msg.context
    ? quickRequest(msg.text, job.received_at) : undefined;
  if (quick?.kind === "reminder") {
    const safe = await ordinaryReminder(auth.actor, msg.text).catch(() => { throw new PlanningError("Check failed"); });
    if (!safe) return reply("Ich kann nur einfache Alltagserinnerungen übernehmen. Woran genau soll ich dich wann erinnern?");
    return offerReminder(client, config, job, msg.to, { at: quick.at, text: quick.subject });
  }
  const { day, planning } = !msg.fragmentCount && conversational && !msg.part && !msg.context
    ? briefingRequest(msg.text, job.received_at) : { day: undefined, planning: false };
  const week = !msg.fragmentCount && !day && conversational && !msg.part && !msg.context && !job.research_parent
    ? weeklyBriefingRequest(msg.text, job.received_at) : undefined;
  const standalone = quick?.kind === "direct";
  const clock = conversational && !msg.part && !job.research_parent ? draftFollowUp(msg.text, job.received_at) : undefined;
  const chat = !!job.research_parent || conversational && !day && !week && !quick && !msg.part && (!legacyPlanner || !!msg.fragmentCount || !!msg.context || !timedTaskRequest(msg.text));
  const lookup = !job.research_parent && !day && !week && !standalone;
  const thread = await loadThread(turn, { history: lookup, cards: lookup, profile: chat && !msg.context });
  const { sources, context, profile } = thread;
  const offered = context?.social?.firstStepDay;
  const step = await offeredStep(turn, thread, offered);
  if (step) return step;
  if (shortAck && (sources.length > 0 || (!context?.exchange && !offered))) return reply(buttonHint);
  const draft = await draftReply(turn, cards, thread, clock);
  if (draft) return draft;
  if (day) return dayBriefing(turn, day, planning);
  if (week) return weekBriefing(turn, week);
  const focus = profilesAllowed(job.binding, msg.to) && !job.research_parent && !msg.part
    ? context?.familyFocus : undefined;
  // Carry the profile reference and eligible masked user turns through
  // thanks, without retaining profile answers or extending any timestamps.
  const lastRead = focus?.recent?.[0]?.at;
  const age = Date.parse(job.received_at) - (lastRead ?? NaN);
  if (chat && !msg.context && !msg.forwarded && !msg.afterFile && !msg.run &&
      !msg.fragmentCount && !sources.length && focus && age >= 0 && age < 30 * 60_000 &&
      focus.memory === profile?.contextRevision && socialTurn(msg.text) === "thanks") {
    const exchange = interruptedExchange(context?.exchange ?? context?.interrupted, focus, job.received_at);
    return { private: true, text: socialReply("thanks", profile.preferences),
      refs: { visible: [], more: false, filter: { match: null, from: null, through: null }, familyFocus: focus, exchange } };
  }
  if (chat && !msg.context && !msg.fragmentCount && !msg.part && !msg.forwarded && !msg.afterFile &&
      !msg.run && !job.research_parent && profilesAllowed(job.binding, msg.to) &&
      profile?.routineTime) {
    return memoryStore(client, config, job, auth).handle(profile.routineTime, msg.to, undefined, msg.text);
  }
  const continuation = routineContinuation(msg.text, focus);
  if (chat && continuation && focus && !msg.context && !msg.forwarded && !msg.part && !msg.run &&
      !msg.afterFile && !job.research_parent && profilesAllowed(job.binding, msg.to))
    return memoryStore(client,config,job,auth).handle(continuation,msg.to,{ focus, current: msg.text });
  const next = await conversation(turn, cards, thread, { chat, focus, offered, replanned });
  if (next === "replan") return pilot(turn, uncertainProfile, true);
  if (next) return next();
  return taskTurn(turn, cards, thread, quick);
}
