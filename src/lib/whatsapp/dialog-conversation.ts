import "server-only";
import { shoppingOverview, completedCount } from "./household-reads";
import { namesOtherPerson } from "@/lib/agent/family-names";
import { key } from "@/lib/agent/family-graph";
import { interruptedExchange } from "@/lib/agent/conversation";
import { archiveEnabled, latestFamilyDocument, searchFamilyArchive } from "./selected-archive";
import type { Reply } from "./messages";
import { initiativeMode, calendarReadEnabled, learningFeatureEnabled, proactiveFeatureEnabled } from "@/lib/agent/capabilities";
import { researchReply } from "@/lib/agent/research-plan";
import { conversationWindow } from "@/lib/agent/conversation";
import { PlanningError } from "@/lib/agent/run";
import { profilesAllowed } from "./family";
import { checkpoint, researchSteps } from "./background";
import { berlinDay } from "@/lib/berlin-date";
import { memoryStore } from "./memory";
import { singleClockTime } from "@/lib/agent/task-clock";
import { readWeekContext } from "./context";
import { busyDays, dayCalendarSlots, matchingDays } from "@/lib/agent/availability";
import { pendingBreak } from "./holidays";
import { protectedNames } from "@/lib/agent/research";
import { stale, type DialogTurn } from "./dialog-turn";
import { type Proposals } from "./dialog-proposals";
import { type Thread } from "./dialog-thread";
import { type Drafts } from "./dialog-drafts";
import { paused } from "./dialog-paused";
import { uploadPlan } from "@/lib/agent/upload-excerpts";
import { uploadReply } from "./dialog-upload";
import { routeAnswer } from "./dialog-answers";

// Build the model context from the same authorized thread used for actions.
// A second incoming message can request a single fresh planning pass.
export async function conversation(turn: DialogTurn, cards: Proposals, thread: Thread, draft: Drafts,
  state: { chat: boolean; canBrief: boolean; replanned: boolean }): Promise<Reply | null | "replan" | undefined> {
  const { client, config, job, auth, msg, reads, conversational, transcribed, refresh, getFamily, unlinkedFileQuestion } = turn;
  const { row, sources, context, profile, source } = thread;
  const { canProposeCalendar } = cards;
  const { chat, canBrief, replanned } = state;
  const { taskDraft } = draft;
  const offered = context?.social?.firstStepDay;
  const focus = profilesAllowed(job.binding, msg.to) && !job.research_parent && !msg.part
    ? context?.familyFocus : undefined;
  const quotedPlan = msg.context && !msg.forwarded && !msg.afterFile && !msg.run && !job.research_parent
    ? context?.planFocus : undefined;
  const canUseList = conversational && msg.command === "text" && (!!msg.messageId || transcribed) &&
    !msg.forwarded && !msg.afterFile && !msg.part && !msg.run &&
    !job.research_parent && !unlinkedFileQuestion;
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
    canProposeCalendar && !msg.forwarded && !msg.run;
  if (chat && (!msg.context || context?.exchange || context?.holidayPlace || focus || quotedPlan || shoppingCard || editingCalendar)) {
    try {
      const { converse } = await import("@/lib/agent/assistant");
      const currentProfile = profile ?? await memoryStore(client, config, job, auth).profile(quotedPlan ? msg.text : undefined);
      if (quotedPlan && (quotedPlan.memory !== currentProfile.contextRevision ||
          !currentProfile.activePlanEvents?.includes(quotedPlan.event) ||
          (await getFamily())?.revision !== quotedPlan.graph)) return stale;
      const steps = job.research_parent ? researchSteps(msg.text) : [msg.text];
      const done = job.research_parent && msg.run ? msg.run.results : [];
      if (msg.run && (msg.run.revision !== currentProfile.revision || done.length >= steps.length)) return stale;
      const focusMatch = focus?.memory === currentProfile.contextRevision;
      // Even on the first turn a known name can veto a guessed relationship.
      // Never send the directory or use a match as permission to read a profile.
      const family = focus && focusMatch && canUseList ? await getFamily() : undefined;
      const prior = focus && family?.revision === focus.graph ? focus : undefined;
      const otherProfileMention = canUseList && profilesAllowed(job.binding, msg.to) &&
        namesOtherPerson(msg.text, [
          ...(prior && family ? family.graph.members.map(m => key(m.name)) : []),
          ...currentProfile.privateNames.map(key),
        ], prior?.person);
      const { recentTurns } = await import("@/lib/agent/conversation");
      const productTurn = shoppingCard && !msg.context && lastCard?.productTopic ? lastCard.interrupted : undefined;
      const previousProduct = productTurn && recentTurns(productTurn, currentProfile.contextRevision, job.received_at)
        .some(turn => turn.at === productTurn.received && turn.text === productTurn.question)
        ? productTurn.question : undefined;
      const aggregateReads = canUseList && !msg.context && auth.scopes.includes("tasks.read");
      let pending;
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
        }
      }
      if (editingCalendar && msg.context && !pending) return stale;
      const schoolQuestion = canUseList && context?.holidayPlace
        ? await pendingBreak(client,source,context.holidayPlace,currentProfile.contextRevision) : undefined;
      if (msg.context && context?.holidayPlace && !schoolQuestion) return stale;
      if (thread.upload && canUseList && !msg.context && !msg.fragmentCount) {
        const upload = thread.upload;
        const uploadDraft = pending?.file?.source === upload.source && pending.file.doc === upload.document;
        const adjacent = upload.focus === "current" && !sources.length && (!pending || uploadDraft);
        // An aside keeps the file in focus only if the thread still holds
        // everything said since. A turn that left no trace may be a new topic.
        const turns = upload.since && !sources.length && (!pending || uploadDraft)
          ? recentTurns(context?.exchange ?? context?.interrupted, currentProfile.contextRevision, job.received_at) : [];
        const asides = upload.since?.map(at => turns.find(turn => Date.parse(turn.at) === Date.parse(at))?.text).reverse() ?? [];
        const plan = await uploadPlan(auth.actor, msg.text, adjacent, !!upload.waiting?.length, {
          asides: asides.every(text => text !== undefined) ? asides : [],
          offer: uploadDraft || (!!upload.offer && !pending && !sources.length),
        });
        if (plan.intent !== "other") {
          if (refresh && !replanned && !transcribed) {
            const arrived = await refresh();
            if (arrived?.pause) return paused(turn, arrived.pause, arrived.once);
            if (arrived) return "replan";
          }
          const open = uploadDraft ? pending : undefined;
          return uploadReply(turn, upload, plan, currentProfile, open && (async () => {
            const { reviseCalendar } = await import("./calendar-actions");
            return reviseCalendar(client, config, job, auth.family, open, {});
          }));
        }
      }
      let courtesy = false;
      let calendarThread = false;
      const answer = await converse({
        onTurn: outcome => { turn.once = outcome.once; courtesy = outcome.courtesy; calendarThread = !!outcome.calendarThread; },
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
        allowFamilyNotes: !!(canUseList && msg.messageId && !msg.context && !msg.fragmentCount && !transcribed),
        allowAdvisor: !!(initiativeMode(job.binding) && canUseList && !msg.context && !msg.fragmentCount &&
          !transcribed && auth.scopes.includes("tasks.propose")),
        allowStyle: canUseList && !msg.context && !msg.fragmentCount && !transcribed && auth.scopes.includes("tasks.propose"),
        allowTimeline:canUseList && !msg.context && !msg.fragmentCount && !transcribed,
        allowRecall:currentProfile.allowRecall,
        previousPlan:!!quotedPlan || !!context && !msg.context && (context.planFocus
          ? context.planFocus.memory===currentProfile.contextRevision && !!currentProfile.activePlanEvents?.includes(context.planFocus.event)
          : !!row?.source && !!currentProfile.activePlanEvents?.includes(row.source)),
        isolated: !!(msg.forwarded || msg.afterFile || msg.run),
        previousPastimeIdea:!!context?.suggestedPastime && !!focus && !msg.context && focusMatch,
        allowPastime:currentProfile.hasPastime && !msg.context && !msg.voice && !msg.part &&
          learningFeatureEnabled(job.binding) && !job.research_parent && !msg.afterFile,
        canCheckBreaks: canUseList && (!msg.context || !!context?.holidayPlace || !!context?.exchange?.holiday),
        pendingBreak: schoolQuestion,
        recentUpload: thread.upload?.focus,
        canBrief, allowCalendarProposal: canProposeCalendar,
        calendarDraft: pending?.command,
        taskDraft: pending ? undefined : taskDraft,
        draftLanguage: taskDraft === "current" ? context?.draftLanguage : undefined,
        allowProactive: proactiveFeatureEnabled(job.binding) && !job.research_parent && !msg.part && !msg.afterFile && !msg.context,
        allowFamilyDetails:currentProfile.hasDetails,
        allowFamilySource:!!focus?.evidence && focusMatch,
        profileTopic: focusMatch ? focus?.field : undefined,
        otherProfileMention,
        profileLanguage: focusMatch ? focus?.language : undefined,
        canRepeatField: !!focus?.field && focusMatch,
        allowFamilyFollowUp: !!focus && focusMatch,
        allowFamily: !job.research_parent && !msg.forwarded && !msg.afterFile && !msg.part && !msg.run &&
          (!msg.context || !!focus) && profilesAllowed(job.binding, msg.to),
        actor: auth.actor, received: job.received_at, text: steps[done.length], reads, voiceNote: transcribed, fragmentCount:msg.fragmentCount, contextTail:msg.contextTail,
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
                memoryStore(client, config, job, auth).routines(slotDay, msg.to).catch(() => undefined),
              ]);
              return {
                hasAllDay: cal.hasAllDay,
                busyIntervals: cal.busyIntervals,
                routineTimes: (dayRoutines?.items ?? []).map(singleClockTime).filter((t): t is string => !!t).sort(),
                routinesUnavailable: !dayRoutines,
                familyRevision: dayRoutines?.familyRevision,
                familyMemoryRevision: dayRoutines?.familyMemoryRevision,
                contextRevision: dayRoutines ? dayRoutines.contextRevision ?? null : undefined,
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
        if(arrived?.pause)return paused(turn, arrived.pause,arrived.once);
        if(arrived)return "replan";
      }
      if (job.research_parent) {
        if (!answer?.text) throw new PlanningError("Missing research result");
        if (steps.length > 1) {
          const short = answer.text.length > 960 ? answer.text.slice(0, 958) + "…" : answer.text;
          const results = [...done, short];
          if (results.length < steps.length) {
            return await checkpoint(client, config, job, msg.to, msg.text, results, currentProfile.revision);
          }
          return { private: true, text: researchReply(results),
            conversational: true, memoryRevision: currentProfile.personalRevision ?? undefined, contextRevision: currentProfile.contextRevision ?? undefined };
        }
        return { private: true, text: "Zu deiner Recherche\n" + answer.text, conversational: true,
          memoryRevision: currentProfile.personalRevision ?? undefined, contextRevision: currentProfile.contextRevision ?? undefined };
      }
      // A passing acknowledgement can bridge a scoped read. Never
      // replay a profile answer or refresh the lifetime of the old turn.
      if (courtesy && !turn.once && answer?.refs && answer.text && focus && focusMatch &&
          !msg.context && !msg.forwarded && !msg.afterFile && !msg.run &&
          !msg.fragmentCount && !sources.length && !pending) {
        const age = Date.parse(job.received_at) - (focus.recent?.[0]?.at ?? NaN);
        if (age >= 0 && age < 30 * 60_000) {
          const exchange = interruptedExchange(context?.exchange ?? context?.interrupted, focus, job.received_at);
          return { ...answer, personalLookup: true,
            refs: { visible: [], more: false, filter: { match: null, from: null, through: null }, familyFocus: focus, exchange } };
        }
      }
      if (!answer) return;
      return routeAnswer(turn, cards, thread, draft, answer, {
        currentProfile, focus, quotedPlan, offered, pending, canUseList, shoppingCard,
        productTurn, previousProduct, canBrief, calendarThread,
      });
    } catch {
      throw new PlanningError("Conversation unavailable");
    }
  }
}
