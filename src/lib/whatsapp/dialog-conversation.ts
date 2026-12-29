import "server-only";
import { busyDays, dayCalendarSlots, matchingDays } from "@/lib/agent/availability";
import { calendarReadEnabled, learningFeatureEnabled, proactiveFeatureEnabled } from "@/lib/agent/capabilities";
import { conversationWindow, recentTurns } from "@/lib/agent/conversation";
import { locationAnchor } from "@/lib/agent/household-location";
import { protectedNames } from "@/lib/agent/research";
import { researchReply } from "@/lib/agent/research-plan";
import { PlanningError } from "@/lib/agent/run";
import { singleClockTime } from "@/lib/agent/task-clock";
import { berlinDay } from "@/lib/berlin-date";
import { checkpoint, researchSteps } from "./background";
import { readWeekContext } from "./context";
import { routeAnswer, type Next } from "./dialog-answers";
import type { Proposals } from "./dialog-proposals";
import type { Thread } from "./dialog-thread";
import { paused } from "./dialog-paused";
import { stale, type DialogTurn } from "./dialog-turn";
import { profilesAllowed } from "./family";
import { completedCount, shoppingOverview } from "./household-reads";
import { memoryStore } from "./memory";
import { archiveEnabled, latestFamilyDocument, searchFamilyArchive } from "./selected-archive";

type Focus = NonNullable<Thread["context"]>["familyFocus"];

// The model sees what this turn may use and names what the person wants.
// Everything that follows from it is checked and run in dialog-answers.
export async function conversation(turn: DialogTurn, cards: Proposals, thread: Thread, state: {
  chat: boolean; focus: Focus; offered?: string; replanned: boolean;
}): Promise<Next | "replan" | undefined> {
  const { client, config, job, auth, msg, reads, conversational, transcribed, refresh, getFamily } = turn;
  const { row, sources, context, profile } = thread;
  const { chat, focus, offered, replanned } = state;
  const quotedPlan = msg.context && !msg.forwarded && !msg.afterFile && !msg.run && !job.research_parent
    ? context?.planFocus : undefined;
  const canUseList = conversational && msg.command === "text" && (!!msg.messageId || transcribed) &&
    !msg.forwarded && !msg.afterFile && !msg.part && !msg.run &&
    !job.research_parent && !turn.unlinkedFileQuestion;
  // The model receives only the topic. The original signed card, cart and undo data stay local.
  const lastCard = canUseList && row && !context
    ? readWeekContext(config, job.binding, auth, row) : undefined;
  const lastWeek = lastCard?.week;
  const ride = !msg.context && lastWeek?.asOf === berlinDay(new Date(job.received_at)) && lastWeek.rideQuestion;
  const rideQuestion = ride && Date.parse(ride.until)>Date.now() ? {
    missing:ride.missing, stance:ride.input.stance, leg:ride.input.leg,
  } : undefined;
  const shoppingCard = lastWeek?.view === "shopping" && lastWeek.asOf === berlinDay(new Date(job.received_at));
  const editingCalendar = (context?.calendarDraft || (!msg.context && context?.calendarSource)) &&
    cards.canProposeCalendar && !msg.forwarded && !msg.run;
  if (!chat || (msg.context && !context?.exchange && !focus && !quotedPlan && !shoppingCard && !editingCalendar)) return;
  try {
    const { converse } = await import("@/lib/agent/assistant");
    const currentProfile = profile ?? await memoryStore(client, config, job, auth).profile(quotedPlan ? msg.text : undefined);
    if (quotedPlan && (quotedPlan.memory !== currentProfile.contextRevision ||
        !currentProfile.activePlanEvents?.includes(quotedPlan.event) ||
        (await getFamily())?.revision !== quotedPlan.graph)) return () => stale;
    const steps = job.research_parent ? researchSteps(msg.text) : [msg.text];
    const done = job.research_parent && msg.run ? msg.run.results : [];
    if (msg.run && (msg.run.revision !== currentProfile.revision || done.length >= steps.length)) return () => stale;
    const anchor = currentProfile.allowRecall && !msg.context && !msg.run && !msg.afterFile &&
      !msg.forwarded && !msg.part && !job.research_parent && profilesAllowed(job.binding, msg.to)
      ? locationAnchor(msg.text) : undefined;
    if (anchor) {
      const answer = await memoryStore(client,config,job,auth).exactLocation(anchor,msg.text,msg.to,currentProfile.revision);
      if (answer) return () => answer;
    }
    const focusMatch = focus?.memory === currentProfile.contextRevision;
    const productTurn = shoppingCard && !msg.context && lastCard?.productTopic ? lastCard.interrupted : undefined;
    const previousProduct = productTurn && recentTurns(productTurn, currentProfile.contextRevision, job.received_at)
      .some(said => said.at === productTurn.received && said.text === productTurn.question)
      ? productTurn.question : undefined;
    const aggregateReads = canUseList && !msg.context && auth.scopes.includes("tasks.read");
    let pending: Awaited<ReturnType<typeof import("./calendar-actions").pendingCalendar>> | undefined;
    if (editingCalendar) {
      const { pendingCalendar } = await import("./calendar-actions");
      if (context?.calendarDraft) {
        pending = await pendingCalendar(client, config, job, msg, row?.source);
      } else if (context?.calendarSource && (!context.exchange || context.exchange.earlierOnly ||
          conversationWindow(context.exchange, currentProfile.contextRevision, job.received_at).previous)) {
        // The original card still has to pass the quoted-reply check,
        // including expiry, binding, grants and consumption.
        const sent = await client.from("wa_jobs").select("sent_digest")
          .eq("event_key", context.calendarSource).eq("binding", job.binding).eq("phase", "sent").maybeSingle();
        if (sent.data?.sent_digest) pending = await pendingCalendar(
          client, config, job, msg, context.calendarSource, sent.data.sent_digest);
        if (pending) {
          const { calendarCorrection, reviseCalendar } = await import("./calendar-actions");
          const card = pending;
          const patch = calendarCorrection(msg.text, job.received_at)?.(card.command);
          if (patch && Object.keys(patch).length) return () => reviseCalendar(client, config, job, auth.family, card, patch);
        }
      }
    }
    if (editingCalendar && msg.context && !pending) return () => stale;
    const answer = await converse({
      onTurn: understood => { turn.once = understood.once; },
      requestCounts: aggregateReads && profilesAllowed(job.binding, msg.to)
        ? () => memoryStore(client,config,job,auth).requestCounts(msg.to) : undefined,
      shoppingOverview: aggregateReads ? () => shoppingOverview(client,job,auth.family,auth.actor) : undefined,
      completedCount: aggregateReads ? day => completedCount(client,auth.family,day) : undefined,
      matchingDays: aggregateReads && calendarReadEnabled(job.binding)
        ? (term,from,through,priorTerm) => matchingDays(client,auth.family,msg.text,term,from,through,priorTerm) : undefined,
      rideQuestion,
      allowHousehold: canUseList && (!msg.context || (shoppingCard && "shopping")),
      allowReminderStatus: canUseList && !msg.context && auth.scopes.includes("tasks.read"),
      briefingTopic: !msg.context && canUseList && context?.briefingTopic,
      birthdayTopic: !msg.context && canUseList && context?.birthdayTopic,
      previousMealDay: !msg.context && lastWeek?.view === "day" && lastWeek.asOf === berlinDay(new Date(job.received_at))
        ? lastWeek.day : undefined,
      previousProduct,
      previousList: shoppingCard ? "shopping" : undefined,
      allowFamilyDocuments: archiveEnabled(job.binding) && calendarReadEnabled(job.binding),
      firstStepOffered: !!offered && !msg.context && !msg.forwarded && !msg.part && !msg.afterFile &&
        !msg.run && !job.research_parent && !sources.length && offered===berlinDay(new Date(job.received_at)),
      allowTimeline:canUseList && !msg.context && !msg.fragmentCount && !transcribed,
      // A follow-up message can join this one after the turn was set up.
      allowFamilyNotes: turn.canEditNotes && !msg.fragmentCount,
      allowRecall:currentProfile.allowRecall,
      previousPlan:!!quotedPlan || !!context && !msg.context && (context.planFocus
        ? context.planFocus.memory===currentProfile.contextRevision && !!currentProfile.activePlanEvents?.includes(context.planFocus.event)
        : !!row?.source && !!currentProfile.activePlanEvents?.includes(row.source)),
      isolated: !!(msg.forwarded || msg.afterFile || msg.run),
      previousPastimeIdea:!!context?.suggestedPastime && !!focus && !msg.context && focusMatch,
      allowPastime:currentProfile.hasPastime && !msg.context && !msg.voice && !msg.part &&
        learningFeatureEnabled(job.binding) && !job.research_parent && !msg.afterFile,
      allowCalendarProposal: cards.canProposeCalendar,
      calendarDraft: pending?.command,
      allowProactive: proactiveFeatureEnabled(job.binding) && !job.research_parent && !msg.part && !msg.afterFile && !msg.context,
      allowFamilyDetails:currentProfile.hasDetails,
      allowFamilySource:!!focus?.evidence && focusMatch,
      profileTopic: focusMatch ? focus?.field : undefined,
      canRepeatField: !!focus?.field && focusMatch,
      allowFamilyFollowUp: !!focus && focusMatch,
      allowFamily: !job.research_parent && (!msg.context || !!focus) && profilesAllowed(job.binding, msg.to),
      actor: auth.actor, received: job.received_at, text: steps[done.length], reads, voiceNote: transcribed, fragmentCount:msg.fragmentCount,
      researchOnly: !!job.research_parent, originalRequest: job.research_parent ? msg.text : undefined, pendingTasks: sources.length, listedTasks: context?.countedTasks ?? (context?.visible.length || undefined),
      calendar: calendarReadEnabled(job.binding)
        ? (from, through) => busyDays(client, auth.family, from, through) : undefined,
      latestDocument: archiveEnabled(job.binding) && !job.research_parent
        ? includeSummary => latestFamilyDocument(client, job, auth, includeSummary) : undefined,
      searchDocuments: archiveEnabled(job.binding) && !job.research_parent
        ? (query: string) => searchFamilyArchive(client, job, auth, query) : undefined,
      familyContext: !job.research_parent && !msg.forwarded && !msg.afterFile && !msg.run
        ? () => memoryStore(client, config, job, auth).sharedContext(msg.to, msg.text) : undefined,
      daySlots: calendarReadEnabled(job.binding)
        ? async (slotDay: string) => {
            const [cal, dayRoutines] = await Promise.all([
              dayCalendarSlots(client, auth.family, slotDay),
              memoryStore(client, config, job, auth).routines(slotDay, msg.to).catch(() => ({ items: [] as string[] })),
            ]);
            return {
              hasAllDay: cal.hasAllDay,
              busyIntervals: cal.busyIntervals,
              routineTimes: dayRoutines.items.map(singleClockTime).filter((t): t is string => !!t).sort(),
            };
          }
        : undefined,
      privateNames: async () => {
        const names = await client.from("family_members").select("name,linked_user_id").eq("family_id", auth.family);
        if (names.error || !names.data) throw Error("Privacy filter unavailable");
        return [...protectedNames(auth.actor, names.data), ...currentProfile.privateNames];
      },
      previous: context?.exchange ?? (!msg.context
        ? context?.interrupted ?? (shoppingCard ? lastCard?.interrupted : undefined) : undefined),
      profile: { personalRevision: currentProfile.personalRevision, preferences: currentProfile.preferences, revision: currentProfile.revision, contextRevision: currentProfile.contextRevision },
    });
    if (refresh && !replanned && canUseList && !msg.context && !transcribed) {
      const arrived=await refresh();
      if (arrived?.pause) {
        const { pause, once } = arrived;
        return () => paused(turn, pause, once);
      }
      if(arrived)return "replan";
    }
    if (job.research_parent) {
      if (!answer?.text) throw new PlanningError("Missing research result");
      if (steps.length > 1) {
        const short = answer.text.length > 960 ? answer.text.slice(0, 958) + "…" : answer.text;
        const results = [...done, short];
        if (results.length < steps.length) {
          const next = await checkpoint(client, config, job, msg.to, msg.text, results, currentProfile.revision);
          return () => next;
        }
        return () => ({ private: true, text: researchReply(results),
          conversational: true, memoryRevision: currentProfile.personalRevision ?? undefined, contextRevision: currentProfile.contextRevision ?? undefined });
      }
      return () => ({ private: true, text: "Zu deiner Recherche\n" + answer.text, conversational: true,
        memoryRevision: currentProfile.personalRevision ?? undefined, contextRevision: currentProfile.contextRevision ?? undefined });
    }
    if (!answer) return;
    return await routeAnswer(turn, cards, thread, answer, {
      currentProfile, focus, quotedPlan, offered, pending, canUseList, shoppingCard: !!shoppingCard, productTurn, previousProduct,
    });
  } catch {
    throw new PlanningError("Conversation unavailable");
  }
}
