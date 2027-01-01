import "server-only";
import { calendarReadEnabled } from "@/lib/agent/capabilities";
import { cardCopy } from "@/lib/agent/card-copy";
import { memoryStore } from "./memory";
import { briefingDay, briefingWeek, dailyBriefing, weeklyBriefing } from "@/lib/agent/briefing";
import { briefingCalendar, weeklyCalendarEntries, type CalendarDayEntry } from "@/lib/agent/availability";
import { answerUpload } from "./recent-upload";
import type { Thread } from "./dialog-thread";
import { stale, type DialogTurn } from "./dialog-turn";

type BriefingSnapshot = Awaited<ReturnType<ReturnType<typeof memoryStore>["routines"]>>;
function briefingDelivery(snapshot: Pick<BriefingSnapshot,
  "plans" | "plansExpires" | "familyRevision" | "familyMemoryRevision" | "revision" | "contextRevision">) {
  const { plans, plansExpires, familyRevision, familyMemoryRevision, revision, contextRevision } = snapshot;
  const hasPlans = plans.length > 0 && plansExpires && familyRevision && (revision || familyMemoryRevision);
  return {
    familyRevision, familyMemoryRevision, memoryRevision: revision, contextRevision,
    ...(hasPlans ? { learnedPlan: true, expires: plansExpires } : {}),
  };
}

export async function readBriefing(turn: DialogTurn, canBrief: boolean, {period, planning}: import("@/lib/agent/turn").BriefingRequest, language: string, upload?: Thread["upload"]) {
  const { client, config, job, auth, msg, reads, resolveTaskAssignees } = turn;
  if (!canBrief) return stale;
  const store = memoryStore(client, config, job, auth);
  const calendarRead = calendarReadEnabled(job.binding);
  const copy = await cardCopy("briefing", language, auth.actor);
  if (period === "week" || period === "nextWeek") {
    const week = briefingWeek(period === "nextWeek", job.received_at);
    if (!week || planning) return stale;
    const { startDay, endDay } = week;
    const snapshot = await store.weekContext(startDay, endDay, msg.to);
    const result = await weeklyBriefing(startDay, endDay, reads, snapshot.routinesByDay,
      calendarRead ? () => weeklyCalendarEntries(client, auth.family, startDay, endDay) : undefined,
      { birthdaysByDay:snapshot.birthdaysByDay, plans:snapshot.plans, resolveTaskAssignees, copy },
      snapshot.preferences);
    return { ...result, private:true, personalLookup:true, conversational:true, calendarRead, ...briefingDelivery(snapshot) };
  }
  const day = briefingDay(period, job.received_at);
  const routines = await store.routines(day, msg.to);
  let listed: CalendarDayEntry[] | undefined;
  const result = await dailyBriefing(day, reads, routines.items,
    calendarRead ? async () => {
      const current = await briefingCalendar(client, auth.family, day);
      listed = current.entries;
      return current;
    } : undefined,
    planning, new Date(job.received_at), routines.preferences,
    { birthdays:routines.birthdays, plans:routines.plans, resolveTaskAssignees, copy });
  const extra = upload && await answerUpload(client, auth, turn.lease, upload, msg.text, language,
    { day, listed, space: 4000 - result.text.length - 2 }).catch(() => undefined);
  return { ...result, private:true, personalLookup:true, conversational:true, calendarRead, ...briefingDelivery(routines),
    ...(extra && { text: result.text + "\n\n" + extra.text, fileRef: extra.fileRef, statusFile: extra.statusFile }) };
}
