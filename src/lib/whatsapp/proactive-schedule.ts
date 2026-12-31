import "server-only";
import { z } from "zod";
import { proactiveFeatureEnabled } from "@/lib/agent/capabilities";
import { cardCopy, fillCopy } from "@/lib/agent/card-copy";
import type { pendingPreference } from "@/lib/agent/contracts";
import { shiftDay } from "@/lib/agent/initiative-preferences";
import { digest, open, seal, type Config } from "./config";
import type { Reply } from "./messages";
import type { Client } from "./preferences";

// Keep in step with the column defaults of wa_proactive_schedules.
export const scheduleDefaults = { morning_time: "07:30", weekly_day: 0, weekly_time: "18:00" };

// Existing local revocation controls must work even when inference is down.
// They can only disable a delivery. All other requests go through the agent.
export function scheduleOptOut(input: string) {
  const text = input.trim().replace(/^bitte\s+/iu, "");
  if (/^(?:morgenbriefing|tagesbriefing|tägliches briefing)\s+(?:aus|deaktivieren|stopp(?:en)?)[.!]?$/iu.test(text))
    return { kind: "morning", enabled: false } as const;
  if (/^(?:wochenbriefing|wochenüberblick|wöchentliches briefing)\s+(?:aus|deaktivieren|stopp(?:en)?)[.!]?$/iu.test(text))
    return { kind: "weekly", enabled: false } as const;
  if (/^(?:hinweise|tageshinweise|familienhinweise)\s+(?:aus|deaktivieren)[.!]?$/iu.test(text))
    return { kind: "nudges", enabled: false } as const;
}

const recipientPayload = z.strictObject({ to: z.string().regex(/^[1-9]\d{6,14}$/) });

export function sealRecipient(config: Pick<Config, "key">, binding: string, to: string) {
  return seal(config, "proactive_recipient:" + binding, recipientPayload.parse({ to }));
}

export function openRecipient(config: Config, binding: string, sealed: string, expectedDigest: string): string | null {
  try {
    const { to } = recipientPayload.parse(open(config, "proactive_recipient:" + binding, sealed));
    return digest(config, "sender", to) === expectedDigest ? to : null;
  } catch {
    return null;
  }
}

export function localClock(now: Date, timezone: string): {
  day: string;
  weekday: number;
  hour: number;
  minute: number;
  hhmm: string;
} {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
  } catch {
    return localClock(now, "Europe/Berlin");
  }
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const hour = Number(get("hour")) % 24;
  const minute = Number(get("minute"));
  return {
    day: `${get("year")}-${get("month")}-${get("day")}`,
    weekday: weekdayMap[get("weekday")] ?? now.getUTCDay(),
    hour,
    minute,
    hhmm: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function isWithinQuietHours(now: Date, timezone: string, quietStart: string, quietEnd: string): boolean {
  const { hhmm } = localClock(now, timezone);
  const current = toMinutes(hhmm);
  const start = toMinutes(quietStart);
  const end = toMinutes(quietEnd);
  if (start === end) return false;
  if (start < end) return current >= start && current < end;
  // Overnight quiet window, e.g. 20:00 -> 08:00
  return current >= start || current < end;
}

// Evaluate local time afresh across DST transitions. Recheck at least once
// per hour in case the recipient changes their preferences in the meantime.
export function nextAttempt(now: Date, current: string, end: string) {
  const delay = Math.min(60, (toMinutes(end) - toMinutes(current) + 1440) % 1440 || 1);
  return new Date(Math.floor(now.getTime() / 60000) * 60000 + delay * 60000).toISOString();
}

export function isSessionWindowOpen(lastInboundAt: string | null | undefined, now: Date): boolean {
  if (!lastInboundAt) return false;
  const ts = Date.parse(lastInboundAt);
  if (!Number.isFinite(ts)) return false;
  const age = now.getTime() - ts;
  return age >= 0 && age < 23.5 * 3_600_000;
}

export function isTimeDue(localHHMM: string, targetHHMM: string, windowMinutes = 29): boolean {
  const current = toMinutes(localHHMM);
  const target = toMinutes(targetHHMM);
  return current >= target && current < target + windowMinutes;
}

export async function touchProactiveInbound(
  client: Client,
  config: Config,
  binding: string,
  to: string,
  receivedAt: string,
) {
  try {
    await client.from("wa_proactive_schedules")
      .update({
        sealed_recipient: sealRecipient(config, binding, to),
        last_inbound_at: receivedAt,
        updated_at: new Date().toISOString(),
      })
      .eq("binding", binding);
  } catch {
    // Non-critical freshness update; never fail an inbound turn.
  }
}

export function weekdayLabel(locale: string, day: number) {
  // 4 January 2026 is a Sunday (day zero in the schedule).
  return new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(Date.UTC(2026, 0, 4 + day));
}

const unavailable: Reply = {
  private: true, personalLookup: true, text: "Automatische Briefings und Hinweise sind hier gerade nicht freigegeben.",
};

export async function readSchedule(client: Client, binding: string, receivedAt: string,
  language?: string, actor?: string): Promise<Reply> {
  if (!proactiveFeatureEnabled(binding)) return unavailable;
  const { data: existing, error } = await client.from("wa_proactive_schedules")
    .select("morning_enabled,morning_time,weekly_enabled,weekly_day,weekly_time,nudges_enabled,timezone,last_morning_day,last_weekly_day")
    .eq("binding", binding).maybeSingle();
  if (error) throw Error("Schedule unavailable");

  const { labels, locale } = await cardCopy("scheduleStatus", language, actor);
  const morning = existing?.morning_enabled ? fillCopy(labels.daily, { time: existing.morning_time }) : labels.dailyOff;
  const weekly = existing?.weekly_enabled
    ? fillCopy(labels.weekday, { day: weekdayLabel(locale, existing.weekly_day), time: existing.weekly_time }) : labels.off;
  const nudges = existing?.nudges_enabled ? labels.on : labels.off;
  const clock = localClock(new Date(receivedAt), existing?.timezone || "Europe/Berlin");
  const slots: [time: string, name: string][] = [];
  let nextDay = clock.day;
  let inWindow = false;
  for (let offset = 0; offset <= 7 && !slots.length; offset++) {
    const day = shiftDay(clock.day, offset);
    const upcoming = (time: string) => {
      if (offset > 0 || time.slice(0, 5) > clock.hhmm) return true;
      if (!isTimeDue(clock.hhmm, time)) return false;
      inWindow = true;
      return true;
    };
    if (existing?.morning_enabled && existing.last_morning_day !== day && upcoming(existing.morning_time))
      slots.push([existing.morning_time.slice(0,5), labels.morning]);
    if (existing?.weekly_enabled && existing.last_weekly_day !== day && (clock.weekday + offset) % 7 === existing.weekly_day && upcoming(existing.weekly_time))
      slots.push([existing.weekly_time.slice(0,5), labels.weekly]);
    nextDay = day;
  }
  const [next] = slots.sort();
  const date = new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" })
    .format(new Date(nextDay));
  return {
    private: true, personalLookup: true,
    refs: { briefingTopic: true, visible: [], more: false, filter: { match: null, from: null, through: null } },
    text: [
      labels.title,
      "• " + labels.morning + ": " + morning,
      "• " + labels.weekly + ": " + weekly,
      "• " + labels.nudges + ": " + nudges,
      next ? fillCopy(inWindow ? labels.soon : labels.next, { name: next[1], time: next[0], date }) : labels.none,
      labels.edit,
    ].join("\n"),
  };
}

type ConfirmedSchedule = Extract<z.infer<typeof pendingPreference>["action"], { kind: "morning" | "weekly" | "nudges" }>;
const disabled = {
  morning: "Alles klar, das tägliche Morgenbriefing ist aus.",
  weekly: "Alles klar, das Wochenbriefing ist aus.",
  nudges: "Alles klar, proaktive Familienhinweise sind aus.",
};

// Only update the opted-out channel. Never insert or replay an old snapshot.
export async function stopSchedule(client: Client, binding: string,
  kind: ConfirmedSchedule["kind"]): Promise<Reply> {
  if (!proactiveFeatureEnabled(binding)) return unavailable;
  const patch = kind === "morning" ? { morning_enabled: false }
    : kind === "weekly" ? { weekly_enabled: false } : { nudges_enabled: false };
  const { error } = await client.from("wa_proactive_schedules")
    .update({ ...patch, updated_at: new Date().toISOString() }).eq("binding", binding);
  if (error) throw Error("Proactive schedule save failed");
  return { private: true, personalLookup: true, text: disabled[kind] };
}

function confirmation(action: ConfirmedSchedule) {
  if (!action.enabled) return disabled[action.kind];
  switch (action.kind) {
    case "morning": return `Alles klar! Ich schicke dir dein Morgenbriefing täglich gegen ${action.time} Uhr. Sag mir einfach Bescheid, wenn du die Zeit ändern oder es pausieren willst.`;
    case "weekly": return `Alles klar! Dein Wochenbriefing kommt immer ${weekdayLabel("de", action.day)} gegen ${action.time} Uhr. Sag mir einfach Bescheid, wenn du etwas anpassen willst.`;
    case "nudges": return "Ich melde mich außerhalb der Ruhezeiten direkt bei Familienanfragen und Antworten. Bei Terminkonflikten oder offenen Aufgaben gebe ich dir höchstens einmal am Tag Bescheid.";
  }
}

// Only the signed preference handler provides this validated snapshot.
// Compare the settings themselves because incoming messages refresh updated_at.
export async function saveSchedule(client: Client, config: Config, binding: string, to: string, receivedAt: string,
  action: ConfirmedSchedule, receipt?: { saved: string; stale: string }): Promise<Reply> {
  if (!proactiveFeatureEnabled(binding)) return unavailable;
  const { expected } = action;
  if (expected === undefined) throw Error("Schedule change requires a confirmed preview");
  const setting = action.kind === "weekly"
    ? { weekly_enabled: action.enabled, weekly_day: action.day, weekly_time: action.time }
    : action.kind === "morning"
      ? { morning_enabled: action.enabled, morning_time: action.time }
      : { nudges_enabled: action.enabled };
  const patch = {
    sealed_recipient: sealRecipient(config, binding, to), last_inbound_at: receivedAt,
    updated_at: new Date().toISOString(), ...setting,
  };
  const schedules = client.from("wa_proactive_schedules");
  const result = await (expected === null
    ? schedules.upsert({ binding, ...scheduleDefaults, ...patch }, { onConflict: "binding", ignoreDuplicates: true })
    : schedules.update(patch).eq("binding", binding).match(expected))
    .select("binding").maybeSingle();
  if (result.error) throw Error("Proactive schedule save failed");
  if (!result.data) {
    // A previous attempt can commit before the job finishes.
    const latest = await client.from("wa_proactive_schedules").select("*").eq("binding", binding).maybeSingle();
    if (latest.error) throw Error("Schedule unavailable");
    const row: Record<string, unknown> | null = latest.data;
    if (!row || !Object.entries(setting).every(([field, value]) => row[field] === value))
      return { private: true, text: receipt?.stale ?? "Deine Einstellungen haben sich geändert. Ich habe sie so gelassen." };
  }
  return { private: true, text: receipt?.saved ?? confirmation(action) };
}

const pageSize = 25;
const schedulePage = z.array(z.object({
  binding: z.uuid(),
  actor_id: z.uuid(),
  family_id: z.uuid(),
  updated_at: z.iso.datetime({ offset: true }),
  subject_digest: z.string().min(1),
  grants: z.array(z.string()),
  sealed_recipient: z.string().nullable(),
  last_inbound_at: z.iso.datetime({ offset: true }).nullable(),
  personal_sealed: z.string().nullable(),
  family_sealed: z.string().nullable(),
  local_day: z.iso.date(),
  morning_enabled: z.boolean().optional(),
  morning_time: z.string().optional(),
  morning_due: z.boolean(),
  weekly_due: z.boolean(),
  nudge_due: z.boolean(),
  timezone: z.string(),
})).max(pageSize);
export type EligibleSchedule = z.infer<typeof schedulePage>[number];

// The workers share this single cursor. Async generators serialize next() calls,
// so a page is fetched once and only when a worker needs another schedule.
export async function* dueSchedules(client: Client) {
  let after: string | undefined;
  for (;;) {
    const page = await client.rpc("wa_proactive_page", { p_after: after });
    if (page.error) throw Error("Schedule lookup failed");
    const rows = schedulePage.parse(page.data);
    // Validate the entire page before handing any of its rows to a sender.
    for (const row of rows) {
      if (after && row.binding <= after) throw Error("Invalid schedule cursor");
      after = row.binding;
    }
    yield* rows;
    if (rows.length < pageSize) return;
  }
}
