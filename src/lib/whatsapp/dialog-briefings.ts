import "server-only";
import { briefingCalendar, weeklyCalendarEntries } from "@/lib/agent/availability";
import { dailyBriefing, weeklyBriefing, type weeklyBriefingRequest } from "@/lib/agent/briefing";
import { calendarReadEnabled } from "@/lib/agent/capabilities";
import type { DialogTurn } from "./dialog-turn";
import { memoryStore } from "./memory";
import type { Reply } from "./messages";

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

export async function dayBriefing(turn: DialogTurn, day: string, planning: boolean): Promise<Reply> {
  const { client, config, job, auth, msg, reads, resolveTaskAssignees } = turn;
  const routines = await memoryStore(client, config, job, auth).routines(day, msg.to);
  const calendarRead = calendarReadEnabled(job.binding);
  const result = await dailyBriefing(day, reads, routines.items,
    calendarRead ? () => briefingCalendar(client, auth.family, day) : undefined, planning, new Date(), routines.preferences,
    { birthdays: routines.birthdays, plans: routines.plans, resolveTaskAssignees });
  return { ...result, private: true, conversational: true, calendarRead, ...briefingDelivery(routines) };
}

export async function weekBriefing(turn: DialogTurn, week: NonNullable<ReturnType<typeof weeklyBriefingRequest>>): Promise<Reply> {
  const { client, config, job, auth, msg, reads, resolveTaskAssignees } = turn;
  const weekCtx = await memoryStore(client, config, job, auth).weekContext(week.startDay, week.endDay, msg.to);
  const calendarRead = calendarReadEnabled(job.binding);
  const result = await weeklyBriefing(
    week.startDay,
    week.endDay,
    reads,
    weekCtx.routinesByDay,
    calendarRead ? () => weeklyCalendarEntries(client, auth.family, week.startDay, week.endDay) : undefined,
    { birthdaysByDay: weekCtx.birthdaysByDay, plans: weekCtx.plans, resolveTaskAssignees },
    weekCtx.preferences,
  );
  return { ...result, private: true, conversational: true, calendarRead, ...briefingDelivery(weekCtx) };
}
