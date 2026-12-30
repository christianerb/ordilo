import "server-only";
import {
  birthdaysOnDay,
  dailyBriefing,
  routinesForDay,
  weeklyBriefing,
  type BriefingBirthday,
  type BriefingPlan,
} from "@/lib/agent/briefing";
import { briefingCalendar, weeklyCalendarEntries } from "@/lib/agent/availability";
import { remindersFor } from "@/lib/agent/calendar-rules";
import { calendarReadEnabled, initiativeMode, learningFeatureEnabled, proactiveFeatureEnabled } from "@/lib/agent/capabilities";
import { caseCheckIn } from "@/lib/agent/cases";
import { followUp } from "@/lib/agent/coordination";
import { shiftDay } from "@/lib/agent/initiative-preferences";
import { plansAt } from "@/lib/agent/plan-history";
import { currentDetails } from "@/lib/agent/personal-details";
import { days, reviewRoutine } from "@/lib/agent/recall";
import { key as normalize, type FamilyGraph } from "@/lib/agent/family-graph";
import { requestHint } from "@/lib/agent/family-requests";
import { watchHint } from "@/lib/agent/watch";
import { channelTaskReads } from "@/lib/channels/tasks";
import { isPushQuietTime } from "@/lib/push";
import { scheduledSuggestion, type Suggestion } from "./advisor";
import { proactiveTemplates, whatsappConfig, type Config } from "./config";
import { loadFamily, loadTaskAssignees } from "./family";
import { decodeMergedMemory, memoryKey } from "./memory";
import type { Client } from "./preferences";
import { dueSchedules, isSessionWindowOpen, localClock, openRecipient, type EligibleSchedule } from "./proactive-schedule";
import { monitorHint } from "./web-monitor";
import { deliverWhatsAppMessage } from "./worker";

async function queuePushFallback(
  client: Client,
  binding: string,
  userId: string,
  familyId: string,
  kind: "morning" | "weekly" | "nudge",
  day: string,
  now: Date,
): Promise<boolean> {
  const { data: pref, error: prefError } = await client.from("notification_preferences")
    .select("enabled")
    .eq("user_id", userId)
    .eq("family_id", familyId)
    .eq("category", "deadlines")
    .maybeSingle();
  if (prefError) throw Error("Push preferences unavailable");
  if (pref?.enabled === false) return false;

  const { data: devices, error: deviceError } = await client.from("push_devices")
    .select("id,timezone")
    .eq("user_id", userId)
    .limit(5);
  if (deviceError) throw Error("Push devices unavailable");
  if (!devices?.length) return false;

  let queued = false;
  for (const device of devices) {
    if (kind === "nudge" && isPushQuietTime(now, device.timezone)) continue;
    const { error } = await client.from("push_deliveries").upsert(
      {
        device_id: device.id,
        user_id: userId,
        family_id: familyId,
        kind: "daily",
        event_key: `proactive:${kind}:${binding}:${day}`,
        state: "pending",
        retry_at: now.toISOString(),
      },
      { onConflict: "device_id,event_key", ignoreDuplicates: true },
    );
    if (!error) queued = true;
  }
  return queued;
}

function templateSummary(text: string): string {
  const singleLine = text.replace(/\s+/gu, " ").trim();
  return singleLine.length > 360 ? singleLine.slice(0, 357).trimEnd() + "…" : singleLine;
}

async function sendProactiveItem(
  client: Client,
  config: Config,
  row: EligibleSchedule,
  to: string | null,
  kind: "morning" | "weekly" | "nudge",
  day: string,
  text: string,
  now: Date,
  sender: typeof deliverWhatsAppMessage,
  suggestion?: Suggestion,
): Promise<"whatsapp_text" | "whatsapp_template" | "push" | "skipped"> {
  const templates = proactiveTemplates();
  const templateName = kind === "morning" ? templates.briefing : kind === "weekly" ? templates.weekly : templates.nudge;

  const eligible = to && suggestion && isSessionWindowOpen(row.last_inbound_at, now)
    && text.length + suggestion.note.length + 2 <= 4000;
  const included = eligible && await suggestion.claim().catch(() => false);
  if (!included) {
    if (suggestion && kind === "nudge") return "skipped";
    const claim = await client.rpc("wa_proactive_claim", {
      p_binding: row.binding, p_kind: kind, p_day: day, p_version: row.updated_at,
    });
    if (claim.error) throw Error("Schedule reservation failed");
    if (!claim.data) return "skipped";
  }

  // Only retry a definite rejection. A timeout can hide a successful send.
  let useTemplate = !isSessionWindowOpen(row.last_inbound_at, now);
  if (to && !useTemplate) {
    const body = included && suggestion ? [text, suggestion.note].filter(Boolean).join("\n\n") : text;
    const res = await sender(config, to, { private: true, text: body });
    if (res.ok) return "whatsapp_text";
    if (res.uncertain) throw Error("Unknown delivery outcome");
    if (included && kind === "nudge") return "skipped";
    useTemplate = res.outsideWindow;
  }
  if (to && useTemplate && templateName) {
    const res = await sender(config, to, {
      private: true, text,
      template: { name: templateName, language: templates.language, params: [templateSummary(text)] },
    });
    if (res.ok) return "whatsapp_template";
    if (res.uncertain) throw Error("Unknown delivery outcome");
  }
  const queued = await queuePushFallback(client, row.binding, row.actor_id, row.family_id, kind, day, now)
    .catch(() => false);
  if (queued) return "push";
  const column = kind === "morning" ? "last_morning_day" : kind === "weekly" ? "last_weekly_day" : "last_nudge_day";
  const patch: Partial<Record<typeof column, null>> = { [column]: null };
  const release = await client.from("wa_proactive_schedules").update(patch)
    .eq("binding", row.binding).eq(column, day);
  if (release.error) throw Error("Schedule release failed");
  throw Error("No delivery channel available");
}

// Only append to an already scheduled briefing. The daily claim deduplicates delivery.
export function routineCheckIn(memory:ReturnType<typeof decodeMergedMemory>,graph:FamilyGraph,now:Date,day:string,timezone:string) {
  if (!memory.initiative || !memory.details?.length) return "";
  const prompts:string[]=[];
  for (const member of graph.members) {
    for (const item of currentDetails(memory.details,graph,member.name,now)) {
      if (item.kind!=="routine" || shiftDay(localClock(new Date(item.observed),timezone).day,80)!==day) continue;
      const prompt=reviewRoutine([item],graph,memory,now);
      if (prompt) prompts.push("\n\n"+member.name+" · "+item.value+prompt);
    }
  }
  return prompts.join("").length<=900 ? prompts.join("") : "\n\nMehrere Routinen laufen bald ab. Prüfe sie bitte mit „Zeige meine Notizen“.";
}

function mergeRoutinesForDay(
  memory: ReturnType<typeof decodeMergedMemory>,
  day: string,
  familyGraph: Awaited<ReturnType<typeof loadFamily>> | undefined,
  now: Date,
) {
  const manual = routinesForDay(memory.notes, day);
  if (!familyGraph || !memory.details?.some(d => d.kind === "routine")) return manual;
  const weekday = new Date(day + "T00:00:00Z").getUTCDay() || 7;
  const seen = new Set(manual.map(n => normalize(n)));
  const merged = [...manual];
  for (const member of familyGraph.graph.members) {
    for (const detail of currentDetails(memory.details, familyGraph.graph, member.name, now)) {
      if (detail.kind !== "routine") continue;
      const d = days(detail.value);
      if (!d.size || !d.has(weekday)) continue;
      const label = normalize(detail.value).includes(normalize(member.name))
        ? detail.value
        : `${member.name}: ${detail.value}`;
      if (!seen.has(normalize(label)) && !seen.has(normalize(detail.value))) {
        seen.add(normalize(label));
        merged.push(label);
      }
    }
  }
  return merged;
}

export async function runProactiveWhatsApp(
  client: Client,
  now = new Date(),
  overrideConfig?: Config | null,
  sender: typeof deliverWhatsAppMessage = deliverWhatsAppMessage,
) {
  const config = overrideConfig !== undefined ? overrideConfig : whatsappConfig();
  const summary = { morning: 0, weekly: 0, nudges: 0, templates: 0, pushFallback: 0, skipped: 0 };
  if (!config) return summary;

  let failures = 0;
  async function attempt(work: () => Promise<void>) {
    try {
      await work();
    } catch {
      failures++;
    }
  }

  const processSchedule = async (raw: EligibleSchedule) => {
    if (!proactiveFeatureEnabled(raw.binding) || !(raw.morning_due || raw.weekly_due || raw.nudge_due)) {
      summary.skipped++;
      return;
    }
    const day = raw.local_day;

    const to = raw.sealed_recipient
      ? openRecipient(config, raw.binding, raw.sealed_recipient, raw.subject_digest)
      : null;

    const auth = { actor: raw.actor_id, family: raw.family_id, scopes: raw.grants };
    let memory = { version: 1 as const, notes: [] as string[] } as ReturnType<typeof decodeMergedMemory>;
    try {
      memory = decodeMergedMemory(config, memoryKey(raw.binding, auth), raw.family_id, {
        sealed: raw.personal_sealed,
        family_sealed: raw.family_sealed,
      });
    } catch {
      // Proceed with empty memory if unreadable
    }

    const mode = initiativeMode(raw.binding);
    const advisor = mode && !memory.advisor?.suspended ? memory.advisor : undefined;
    const suggest = (lane: "morning" | "nudge") =>
      advisor && to && isSessionWindowOpen(raw.last_inbound_at, now)
        ? scheduledSuggestion(client, config, raw, to, advisor, lane, localClock(now, raw.timezone).hhmm)
        : undefined;
    const prefs = { short: memory.short, emojis: memory.emojis, tone: memory.tone };
    const reads = channelTaskReads(client, { provider: "whatsapp", binding: raw.binding, digest: raw.subject_digest });
    const urgentOnly = mode === "active" && advisor?.level === "timely";
    const briefingDue = raw.morning_due || raw.weekly_due;
    const family = to && (briefingDue || !urgentOnly)
      ? await loadFamily(client, config, raw.binding, to, auth).catch(() => undefined) : undefined;
    const resolveTaskAssignees = (taskIds: readonly string[]) =>
      loadTaskAssignees(client, raw.family_id, taskIds, family?.graph.members);
    const calEnabled = calendarReadEnabled(raw.binding);

    const activePlans: BriefingPlan[] = briefingDue && family && learningFeatureEnabled(raw.binding)
      ? plansAt(memory, family.graph, now).slice(0, 3).map(p => ({
          person: family.graph.members.find(m => m.id === p.member)?.name,
          statement: p.statement,
        }))
      : [];

    const send = async (kind: "morning" | "weekly" | "nudge", text: string, suggestion?: Suggestion) => {
      const outcome = await sendProactiveItem(client, config, raw, to, kind, day, text, now, sender, suggestion);
      if (outcome === "skipped") {
        summary.skipped++;
        return;
      }
      summary[kind === "nudge" ? "nudges" : kind]++;
      if (outcome === "whatsapp_template") summary.templates++;
      if (outcome === "push") summary.pushFallback++;
    };

    if (raw.morning_due) await attempt(async () => {
      const rules = calEnabled && raw.grants.includes("tasks.read") ? memory.cases?.rules : undefined;
      const nextTitles = rules?.entries.some(r => r.tomorrow && !r.paused)
        ? await briefingCalendar(client, raw.family_id, shiftDay(day, 1)).then(result => result.entries.map(e => e.title)).catch(() => [])
        : [];
      const items = mergeRoutinesForDay(memory, day, family, now);
      const birthdays: BriefingBirthday[] = family ? birthdaysOnDay(family.graph.members, day) : [];
      const briefing = await dailyBriefing(
        day,
        reads,
        items,
        calEnabled ? () => briefingCalendar(client, raw.family_id, day) : undefined,
        false,
        now,
        prefs,
        { birthdays, plans: activePlans, resolveTaskAssignees,
          calendarReminders: titles => remindersFor(rules, titles, nextTitles) },
      );
      const hint = family ? requestHint(memory, family.graph, now) : "";
      const result = hint && briefing.text.length + hint.length <= 3800
        ? { ...briefing, text: hint + briefing.text } : briefing;
      const review=family && learningFeatureEnabled(raw.binding)
        ? routineCheckIn(memory,family.graph,now,day,raw.timezone) : "";
      const pending = memory.initiative && !(advisor && mode !== "shadow")
        ? await followUp(shiftDay(day, -1), reads) : "";
      let text = result.text;
      for (const hint of [review, pending]) {
        if (hint && text.length + hint.length + 2 <= 3800) text += "\n\n" + hint.trim();
      }
      const checkIn = raw.grants.includes("tasks.read") ? caseCheckIn(memory, day) : "";
      if (checkIn.length + text.length <= 4000) text = checkIn + text;
      const notice = text.length <= 3850 && raw.grants.includes("tasks.read")
        ? await monitorHint(client,config,{ binding:raw.binding,actor:auth.actor },now) : "";
      await send("morning", notice + text, await suggest("morning"));
    });

    if (raw.weekly_due) await attempt(async () => {
      const weekday = new Date(day + "T00:00:00Z").getUTCDay();
      const startDay = weekday === 0 ? shiftDay(day, 1) : day;
      const endDay = shiftDay(startDay, 6);
      const routinesByDay: Record<string, string[]> = {};
      const birthdaysByDay: Record<string, BriefingBirthday[]> = {};
      for (let i = 0; i < 7; i++) {
        const d = shiftDay(startDay, i);
        routinesByDay[d] = mergeRoutinesForDay(memory, d, family, now);
        if (family) birthdaysByDay[d] = birthdaysOnDay(family.graph.members, d);
      }
      const result = await weeklyBriefing(
        startDay,
        endDay,
        reads,
        routinesByDay,
        calEnabled ? () => weeklyCalendarEntries(client, raw.family_id, startDay, endDay) : undefined,
        { birthdaysByDay, plans: activePlans, resolveTaskAssignees },
        prefs,
      );
      await send("weekly", result.text);
    });

    if (raw.nudge_due) await attempt(async () => {
      const urgent = await suggest("nudge");
      const hint = urgentOnly ? "" : await watchHint(
        day,
        reads,
        mergeRoutinesForDay(memory, day, family, now),
        now,
        calEnabled ? () => briefingCalendar(client, raw.family_id, day) : undefined,
        localClock(now, raw.timezone).hour >= 15,
      );
      if (hint || urgent) await send("nudge", hint ?? "", urgent);
      else summary.skipped++;
    });
  };

  // A slow recipient occupies just one slot, even across page boundaries.
  const schedules = dueSchedules(client);
  async function worker() {
    for await (const row of schedules) await attempt(() => processSchedule(row));
  }
  await Promise.all(Array.from({ length: 5 }, () => attempt(worker)));
  if (failures) console.warn("whatsapp.proactive_failed", { failures });
  return { ...summary, ...(failures ? { failures } : {}) };
}
