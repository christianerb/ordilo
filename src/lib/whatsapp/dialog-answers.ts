import "server-only";
import { mentionsName } from "@/lib/agent/family-names";
import { memberSearch } from "./selected-archive";
import type { Reply } from "./messages";
import { familyCopy } from "@/lib/agent/family-copy";
import { cardCopy } from "@/lib/agent/card-copy";
import { profilesAllowed } from "./family";
import { resolveFamilyIntent, resolveFollowUp } from "@/lib/agent/family-intent";
import { berlinDay } from "@/lib/berlin-date";
import { firstStep } from "@/lib/agent/first-step";
import { memoryStore } from "./memory";
import { calendarWrites } from "./permissions";
import { ordinaryReminder } from "@/lib/agent/plan";
import { holidays } from "./holidays";
import { pendingReminders, watchesEnabled, offerReminder } from "./reminders";
import { reply, stale, type DialogTurn } from "./dialog-turn";
import { type Proposals } from "./dialog-proposals";
import { type Thread } from "./dialog-thread";
import { answerUpload } from "./recent-upload";
import { uploadReference } from "@/lib/agent/upload-excerpts";
import { waitForFile } from "./documents";
import { readBriefing } from "./dialog-briefings";
import { type Drafts } from "./dialog-drafts";
import { previewHistory, recentTurns } from "@/lib/agent/conversation";
import type { converse } from "@/lib/agent/assistant";
import type { pendingCalendar } from "./calendar-actions";

type Answer = NonNullable<Awaited<ReturnType<typeof converse>>>;
type Context = NonNullable<Thread["context"]>;

// Dispatch only after planning. Execution failures must reach the queue,
// whereas a failed interpretation can safely return its quota.
export async function routeAnswer(turn: DialogTurn, cards: Proposals, thread: Thread, draft: Drafts, answer: Answer, state: {
  currentProfile: NonNullable<Thread["profile"]>;
  focus: Context["familyFocus"];
  quotedPlan?: Context["planFocus"];
  offered?: string;
  pending?: Awaited<ReturnType<typeof pendingCalendar>>;
  canUseList: boolean;
  shoppingCard: boolean;
  productTurn?: Context["interrupted"];
  previousProduct?: string;
  canBrief: boolean;
  calendarThread: boolean;
}): Promise<Reply | null | undefined> {
  const { client, config, job, auth, msg, reads, transcribed, resolveAssignee, once } = turn;
  const { row, sources, context } = thread;
  const { currentProfile, focus, quotedPlan, offered, pending, canUseList, shoppingCard,
    productTurn, previousProduct, canBrief, calendarThread } = state;
  const { reschedule, readDraft } = draft;
  const { offerAppointment } = cards;
  if (answer.firstStep) {
    if (!offered || sources.length || msg.context || msg.forwarded || msg.part || msg.afterFile ||
        msg.run || job.research_parent || offered!==berlinDay(new Date(job.received_at))) return stale;
    return { private:true, conversational:true, personalLookup:true,
      memoryRevision:currentProfile.personalRevision ?? undefined,
      contextRevision:currentProfile.contextRevision ?? undefined,
      ...await firstStep(reads, new Date(job.received_at), answer.cardLanguage, auth.actor) };
  }
  if(answer.offerStep && answer.refs && !msg.context && !sources.length){
    return {...answer, refs:{...answer.refs,social:{turn:"overwhelmed" as const,depth:1,firstStepDay:berlinDay(new Date(job.received_at))}}};
  }
  const exchange = answer.refs?.exchange;
  const checkSource = canUseList && !pending && !sources.length && !calendarThread &&
    answer.text && exchange?.language && !exchange.lookup && !exchange.webLookup && !answer.fileSearch &&
    !answer.calendarRead && !answer.weekVersion && !answer.offerStep;
  const source = thread.upload && (answer.uploadRead || checkSource)
    ? await uploadReference(auth.actor, msg.text, thread.upload.focus === "current").catch(() => undefined)
    : undefined;
  if (answer.uploadRead || source === "lastAttachment") {
    const uploadLanguage = answer.uploadRead ? answer.cardLanguage : exchange?.language;
    if (!uploadLanguage || !thread.upload || !canUseList || msg.context || msg.fragmentCount) return stale;
    const upload = thread.upload;
    const revisions = {
      memoryRevision: currentProfile.personalRevision ?? undefined,
      contextRevision: currentProfile.contextRevision ?? undefined,
    };
    if (source !== "lastAttachment") {
      const notice = source === "declined" ? "Ich lese die Datei nicht vor." : "Ich konnte deine Frage keiner Datei sicher zuordnen.";
      return { ...reply(notice), ...revisions, personalLookup: true, conversational: true };
    }
    const reading = await answerUpload(client, auth, turn.lease, upload, msg.text, uploadLanguage, {
      defer: once ? undefined : notice => waitForFile(client, config, job, msg, upload.document, notice,
        { language: uploadLanguage, ...revisions }),
    });
    if (reading === null) return null; // The encrypted continuation owns delivery.
    return reading ? { ...reading, ...revisions } : stale;
  }
  if (answer.briefing) return readBriefing(turn, canBrief, answer.briefing, answer.cardLanguage, thread.upload);
  if (answer.draftTiming) return reschedule(answer.draftTiming, answer.cardLanguage);
  if (answer.draftStatus || answer.draftContent)
    return readDraft(answer.cardLanguage, answer.draftContent, currentProfile.personalRevision ?? undefined);
  if (answer.advisor) {
    if (!canUseList || transcribed || once) return stale;
    const { proposeAdvisor } = await import("./advisor-settings");
    return proposeAdvisor(client, config, job, auth, msg, answer.advisor, answer.cardLanguage);
  }
  if (answer.familyNote) {
    if (!canUseList || transcribed || (once && ["add", "replace"].includes(answer.familyNote.action))) return stale;
    const { familyNote } = await import("./family-notes");
    return familyNote(client, config, job, auth, msg, answer.familyNote);
  }
  if (answer.stylePreview) {
    const { proposeStyle } = await import("./preferences");
    return proposeStyle(client, config, job, auth, msg, answer.stylePreview, answer.cardLanguage);
  }
  if (answer.timeline) {
    const { timeline } = await import("./preferences");
    return timeline(client,config,job,auth,msg,answer.timeline);
  }
  if (answer.privateQuery) return memoryStore(client,config,job,auth).retrieve(
    answer.privateQuery,msg.text,msg.to,currentProfile.revision,
    quotedPlan ? { focus: quotedPlan, hints: false } :
    !msg.context && !msg.forwarded && !msg.afterFile && !msg.run
      ? {previous:context ? row?.source : undefined,focus:context?.planFocus, hints:watchesEnabled(job.binding,msg.to)} : undefined);
  if (answer.memorySource || answer.personalDetail)
    return memoryStore(client,config,job,auth).recall(answer.personalDetail,msg.text,msg.to,focus);
  async function clarifySubject(fallback: string) {
    const language = answer && "familyLanguage" in answer ? answer.familyLanguage : undefined;
    const copy = await cardCopy("subject", language, auth.actor);
    return copy.locale === "de" ? fallback : copy.labels.clarify;
  }
  async function familyReply(result: Promise<Reply | null>) {
    const reply = await result;
    if (reply?.unresolvedSubject) {
      delete reply.unresolvedSubject;
      reply.text = await clarifySubject(reply.text);
      return reply;
    }
    if (reply?.refs?.familyFocus && answer && "familyLanguage" in answer && answer.familyLanguage) {
      reply.refs.familyFocus.language = answer.familyLanguage;
      reply.text = await familyCopy(reply.text, reply.refs.familyFocus, auth.actor,
        "profileForm" in answer ? answer.profileForm : undefined);
    }
    return reply;
  }
  if (answer.familyFollowUp) {
    if (!focus) return reply(await clarifySubject("Wen genau meinst du?"));
    const field = answer.familyFollowUp;
    const store = memoryStore(client, config, job, auth);
    return familyReply(store.handle(resolveFollowUp(field, focus.person, answer.familySelectors, focus), msg.to, { focus, current: msg.text }));
  }
  if (answer.familyDocument) return memberSearch(client,config,{ ...job, binding: job.binding },auth,
    msg.to,msg.text,answer.familyDocument);
  if (answer.familyReference) return familyReply(memoryStore(client,config,job,auth).reference(answer.familyReference,msg.text,msg.to,focus));
  if (answer.familySummary) return memoryStore(client,config,job,auth).summary(answer.familySummary,msg.text,msg.to, new Date(job.received_at));
  if (answer.familyPath) return familyReply(memoryStore(client,config,job,auth).path(answer.familyPath,msg.text,msg.to));
  if (answer.familyIntent) {
    const command = resolveFamilyIntent(answer.familyIntent, msg.text);
    const { person, field, relative } = answer.familyIntent;
    if ((field === "birthday" || field === "age") && relative && !person)
      return familyReply(memoryStore(client,config,job,auth).path({ field, anchor: null, steps: [relative] },msg.text,msg.to));
    if (!command && person && !relative && field !== "names" && field !== "about") {
      return familyReply(memoryStore(client,config,job,auth).reference({ person, field, selectors: answer.familyIntent.selectors },msg.text,msg.to));
    }
    if (!command) return reply(await clarifySubject("Wen genau meinst du?"));
    return familyReply(memoryStore(client, config, job, auth).handle(command, msg.to,undefined,msg.text));
  }
  if (answer.schoolBreak) {
    return await holidays(client,config,job,auth,msg,{
      request:answer.schoolBreak,language:answer.cardLanguage,once,unavailable:answer.unavailable,
      home:currentProfile.preferences.home,revision:currentProfile.contextRevision,
    }) ?? stale;
  }
  if (answer.calendarRevision) {
    if (!pending) return stale;
    const { reviseCalendar } = await import("./calendar-actions");
    const { assignee } = answer.calendarRevision;
    const resolved = assignee && pending.command.action === "create" ? await resolveAssignee(assignee) : null;
    return reviseCalendar(client, config, job, auth.family, pending, {
      ...answer.calendarRevision, responsible: resolved && resolved !== "ambiguous" ? resolved : undefined,
    });
  }
  if (answer.calendarOffer) {
    if (!calendarWrites(job.binding, msg.to, auth.scopes)) return stale;
    const preview = await offerAppointment(answer.calendarOffer, answer.cardLanguage);
    // A reported change may refer to a proposed event that was never saved.
    // Preserve the speaker's words across a failed lookup, without reviving
    // the old draft, its controls, or any result from the calendar.
    if (!pending || !canBrief || transcribed || once || !preview || preview.refs || preview.buttons?.length)
      return preview;
    return { ...preview, refs: { visible: [], more: false, filter: { match: null, from: null, through: null },
      interrupted: previewHistory(context?.exchange ?? context?.interrupted,
        currentProfile.contextRevision, job.received_at, msg.text) } };
  }
  if (answer.household) {
    if (!canUseList || (msg.context && (!shoppingCard || answer.household.kind !== "groceries"))) return stale;
    const tool = answer.household;
    if (tool.kind === "groceries" || tool.kind === "mealPlan" || tool.kind === "weekPlan" || tool.kind === "ridePlan") {
      const { familyPlannerReply } = await import("./family-planner");
      const result = await familyPlannerReply(client, config, job, auth, msg, transcribed, tool, previousProduct);
      // The product has been grounded in the current request by toolIntent.
      // Carry only that masked subject, never a quantity, owner or card.
      if (!msg.context && tool.kind === "groceries" &&
          (tool.input.action === "pantry" || tool.input.action === "owner") &&
          result?.refs?.week?.view === "shopping" && !result.refs.week.proposed) {
        result.refs.productTopic = true;
        if (previousProduct && tool.input.items[0].name === previousProduct) {
          result.refs.interrupted = productTurn;
          return result;
        }
        const { remember, earlierUserTurns } = await import("@/lib/agent/conversation");
        const revision = currentProfile.contextRevision;
        const { exchange } = remember(tool.input.items[0].name, "", revision);
        exchange.received = job.received_at;
        exchange.language = tool.language;
        exchange.earlier = recentTurns(result.refs.interrupted, revision, job.received_at);
        result.refs.interrupted = earlierUserTurns(exchange, revision, job.received_at);
      }
      return result ?? stale;
    }
    if (!profilesAllowed(job.binding, msg.to)) return stale;
    if (tool.kind === "daycareDraft") {
      const { daycarePreview } = await import("./daycare");
      return daycarePreview(client, config, job, auth, msg, tool.input, transcribed);
    }
    const store = memoryStore(client, config, job, auth);
    const { action, person, excerpt } = tool.input;
    if (action === "list") {
      if (person && !mentionsName(msg.text, person)) return reply("Mit wem möchtest du die Absprachen sehen?");
      return store.handle({ kind: "familyRequest", action, view: tool.view, person }, msg.to);
    }
    if (!person || !mentionsName(msg.text, person) || !excerpt || !msg.text.includes(excerpt))
      return reply("Wen soll ich was fragen? Nenn mir bitte den Namen und deine Frage.");
    const { previewRequest } = await import("./spoken-request");
    const preview = await previewRequest(client, config, job, auth, msg, person, excerpt, tool.language, tool.reported);
    if (tool.reported && preview.refs && !once && !msg.context && !transcribed && !msg.fragmentCount &&
        (preview.refs.spokenRequest || preview.refs.preference?.action.kind === "familyNote")) {
      preview.refs.interrupted = previewHistory(context?.exchange ?? context?.interrupted,
        currentProfile.contextRevision, job.received_at, msg.text);
    }
    return preview;
  }
  if (answer.proactiveCommand) {
    if (answer.proactiveCommand.kind !== "status") {
      const { proposeSchedule } = await import("./preferences");
      return proposeSchedule(client, config, job, auth, msg, answer.proactiveCommand, answer.cardLanguage, transcribed);
    }
    const { readSchedule } = await import("./proactive-schedule");
    return readSchedule(client, job.binding, job.received_at, answer.cardLanguage, auth.actor);
  }
  if (answer.reminderStatus) return {
    ...await pendingReminders(client, job.binding, job.received_at, answer.cardLanguage, auth.actor),
    memoryRevision: currentProfile.personalRevision ?? undefined,
    contextRevision: currentProfile.contextRevision ?? undefined,
  };
  if (answer.reminderOffer) {
    const safe = await ordinaryReminder(auth.actor, msg.text, answer.reminderOffer, job.received_at);
    const copy = await cardCopy("reminder", answer.cardLanguage, auth.actor);
    if (!safe) return reply(copy.labels.clarify);
    return offerReminder(client, config, job, msg.to, answer.reminderOffer, copy);
  }
  if (pending?.command.action === "create" && !msg.context && answer.refs?.exchange) {
    const { title, location } = pending.command;
    const venue = (location || title).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    const query = msg.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    const related = answer.refs.exchange.webLookup
      ? venue.length >= 4 && query.includes(venue)
      : calendarThread;
    if (related) return { ...answer, refs: { ...answer.refs,
      calendarSource: pending.ref.source_key, calendarTask: pending.command.taskSource } };
  }
  if (answer.taskAccess) turn.taskAccess = answer.taskAccess;
  else {
    if (!canUseList || !answer.text || !answer.refs?.exchange || sources.length || pending) return answer;
    const { inlineSuggestion } = await import("./advisor");
    return inlineSuggestion(turn, answer);
  }
}
