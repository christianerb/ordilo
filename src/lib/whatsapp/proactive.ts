import { scheduledSuggestion, type Suggestion } from "./advisor";
import { initiativeMode } from "@/lib/agent/capabilities";
import { caseCheckIn } from "@/lib/agent/cases";
import "server-only";
import { z } from "zod";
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
import { calendarReadEnabled, learningFeatureEnabled, proactiveFeatureEnabled } from "@/lib/agent/capabilities";
import { followUp } from "@/lib/agent/coordination";
import { plansAt } from "@/lib/agent/plan-history";
import { currentDetails } from "@/lib/agent/personal-details";
import { days, reviewRoutine } from "@/lib/agent/recall";
import { key as normalize, type FamilyGraph } from "@/lib/agent/family-graph";
import { requestHint } from "@/lib/agent/family-requests";
import { watchHint } from "@/lib/agent/watch";
import { channelTaskReads } from "@/lib/channels/tasks";
import { isPushQuietTime } from "@/lib/push";
import type { createClient } from "@/lib/supabase/admin";
import { digest, open, proactiveTemplates, seal, whatsappConfig, type Config } from "./config";
import { loadFamily, loadTaskAssignees } from "./family";
import { decodeMergedMemory, memoryKey } from "./memory";
import type { Reply } from "./messages";
import { monitorHint } from "./web-monitor";
import { deliverWhatsAppMessage } from "./worker";

type Client = ReturnType<typeof createClient>;

export type ProactiveCommand =
  | { kind: "morning"; enabled: boolean; time?: string }
  | { kind: "weekly"; enabled: boolean; day?: number; time?: string }
  | { kind: "nudges"; enabled: boolean }
  | { kind: "status" };

const WEEKDAY_NAMES = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"] as const;
const WEEKDAY_PARSE: Record<string, number> = {
  sonntag: 0, sonntags: 0,
  montag: 1, montags: 1,
  dienstag: 2, dienstags: 2,
  mittwoch: 3, mittwochs: 3,
  donnerstag: 4, donnerstags: 4,
  freitag: 5, freitags: 5,
  samstag: 6, samstags: 6,
};

// Keep in step with the column defaults of wa_proactive_schedules.
export const scheduleDefaults = { morning_time: "07:30", weekly_day: 0, weekly_time: "18:00" };

function parseTime(raw?: string): string | undefined {
  if (!raw) return undefined;
  const m = /^(?:um\s+)?([01]?\d|2[0-3])(?:[:.](\d{2}))?(?:\s*uhr)?$/iu.exec(raw.trim());
  if (!m) return undefined;
  const hour = Number(m[1]);
  const minute = m[2] ? Number(m[2]) : 0;
  if (minute > 59) return undefined;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function parseProactiveCommand(input: string): ProactiveCommand | undefined {
  const text = input.trim().replace(/^bitte\s+/iu, "");
  if (/^(?:meine briefings|briefing[- ]?status|proaktive hinweise)[?!.]?$/iu.test(text)) {
    return { kind: "status" };
  }
  const morningOff = /^(?:morgenbriefing|tagesbriefing|tägliches briefing)\s+(?:aus|deaktivieren|stopp(?:en)?)[.!]?$/iu.exec(text);
  if (morningOff) return { kind: "morning", enabled: false };

  const morningOn = /^(?:morgenbriefing|tagesbriefing|tägliches briefing)\s+(?:(?:an|aktivieren|täglich)(?:\s+(.{2,20}))?|(um\s+.{1,16}))[.!]?$/iu.exec(text);
  if (morningOn) {
    const rawTime = morningOn[1] ?? morningOn[2];
    const time = parseTime(rawTime);
    if (rawTime && !time) return undefined;
    return { kind: "morning", enabled: true, ...(time ? { time } : {}) };
  }

  const weeklyOff = /^(?:wochenbriefing|wochenüberblick|wöchentliches briefing)\s+(?:aus|deaktivieren|stopp(?:en)?)[.!]?$/iu.exec(text);
  if (weeklyOff) return { kind: "weekly", enabled: false };

  const weeklyOn = /^(?:wochenbriefing|wochenüberblick|wöchentliches briefing)\s+(?:(?:an|aktivieren)(?:\s+(sonntags?|montags?|dienstags?|mittwochs?|donnerstags?|freitags?|samstags?))?(?:\s+(.{2,20}))?|(sonntags?|montags?|dienstags?|mittwochs?|donnerstags?|freitags?|samstags?)(?:\s+(.{2,20}))?)[.!]?$/iu.exec(text);
  if (weeklyOn) {
    const rawDay = weeklyOn[1] ?? weeklyOn[3];
    const rawTime = weeklyOn[2] ?? weeklyOn[4];
    const day = rawDay ? WEEKDAY_PARSE[rawDay.toLowerCase()] : undefined;
    const time = parseTime(rawTime);
    if (rawTime && !time) return undefined;
    return { kind: "weekly", enabled: true, ...(day !== undefined ? { day } : {}), ...(time ? { time } : {}) };
  }

  const nudges = /^(?:hinweise|tageshinweise|familienhinweise)\s+(an|aus|aktivieren|deaktivieren)[.!]?$/iu.exec(text);
  if (nudges) {
    const enabled = /^(?:an|aktivieren)$/iu.test(nudges[1]);
    return { kind: "nudges", enabled };
  }
  return undefined;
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

function addDays(isoDay: string, offset: number): string {
  const d = new Date(isoDay + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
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

export async function handleProactiveCommand(
  client: Client,
  config: Config,
  binding: string,
  to: string,
  receivedAt: string,
  command: ProactiveCommand,
  expected?: z.infer<typeof import("@/lib/agent/contracts").scheduleSnapshot> | null,
  receipt?: {saved:string; stale:string},
): Promise<Reply> {
  if (!proactiveFeatureEnabled(binding)) {
    return { private: true, text: "Automatische Briefings und Hinweise sind hier gerade nicht freigegeben." };
  }
  const { data: existing, error: readError } = await client.from("wa_proactive_schedules")
    .select("*")
    .eq("binding", binding)
    .maybeSingle();

  if (readError) throw Error("Schedule unavailable");
  if (command.kind === "status") {
    const morning = existing?.morning_enabled ? `an (${existing.morning_time} Uhr)` : "aus";
    const weekly = existing?.weekly_enabled
      ? `an (${WEEKDAY_NAMES[existing.weekly_day] ?? "Sonntag"} ${existing.weekly_time} Uhr)`
      : "aus";
    const nudges = existing?.nudges_enabled ? "an" : "aus";
    const clock = localClock(new Date(receivedAt), existing?.timezone || "Europe/Berlin");
    const slots: [time: string, name: string][] = [];
    let nextDay = "";
    let inWindow = false;
    for (let offset = 0; offset <= 7 && !slots.length; offset++) {
      const day = addDays(clock.day, offset);
      const upcoming = (time: string) => {
        if (offset > 0 || time.slice(0, 5) > clock.hhmm) return true;
        if (!isTimeDue(clock.hhmm, time)) return false;
        inWindow = true;
        return true;
      };
      if (existing?.morning_enabled && existing.last_morning_day !== day && upcoming(existing.morning_time))
        slots.push([existing.morning_time.slice(0,5), "Morgenbriefing"]);
      if (existing?.weekly_enabled && existing.last_weekly_day !== day && (clock.weekday + offset) % 7 === existing.weekly_day && upcoming(existing.weekly_time))
        slots.push([existing.weekly_time.slice(0,5), "Wochenbriefing"]);
      nextDay = day.split("-").reverse().join(".");
    }
    const [next] = slots.sort();
    return {
      private: true,
      refs: {briefingTopic:true, visible:[], more:false, filter:{match:null,from:null,through:null}},
      text: [
        "Deine automatischen Briefings",
        `• Morgenbriefing: ${morning}`,
        `• Wochenbriefing: ${weekly}`,
        `• Familienhinweise: ${nudges}`,
        !next ? "Gerade ist kein Briefing geplant."
          : inWindow ? `Kommt gleich: ${next[1]}, geplant für ${next[0]} Uhr.`
            : `Als Nächstes: ${next[1]} am ${nextDay} um ${next[0]} Uhr.`,
        "Sag mir einfach Bescheid, wenn ich eine Zeit ändern oder etwas ein- oder ausschalten soll.",
      ].join("\n"),
    };
  }

  const base = {
    binding,
    sealed_recipient: sealRecipient(config, binding, to),
    last_inbound_at: receivedAt,
    morning_enabled: existing?.morning_enabled ?? false,
    morning_time: existing?.morning_time ?? scheduleDefaults.morning_time,
    weekly_enabled: existing?.weekly_enabled ?? false,
    weekly_day: existing?.weekly_day ?? scheduleDefaults.weekly_day,
    weekly_time: existing?.weekly_time ?? scheduleDefaults.weekly_time,
    nudges_enabled: existing?.nudges_enabled ?? false,
    updated_at: new Date().toISOString(),
  };

  let confirmation: string;
  if (command.kind === "morning") {
    base.morning_enabled = command.enabled;
    if (command.time) base.morning_time = command.time;
    confirmation = command.enabled
      ? `Alles klar! Ich schicke dir dein Morgenbriefing täglich gegen ${base.morning_time} Uhr. Sag mir einfach Bescheid, wenn du die Zeit ändern oder es pausieren willst.`
      : "Alles klar, das tägliche Morgenbriefing ist aus.";
  } else if (command.kind === "weekly") {
    base.weekly_enabled = command.enabled;
    if (command.day !== undefined) base.weekly_day = command.day;
    if (command.time) base.weekly_time = command.time;
    confirmation = command.enabled
      ? `Alles klar! Dein Wochenbriefing kommt immer ${WEEKDAY_NAMES[base.weekly_day]} gegen ${base.weekly_time} Uhr. Sag mir einfach Bescheid, wenn du etwas anpassen willst.`
      : "Alles klar, das Wochenbriefing ist aus.";
  } else {
    base.nudges_enabled = command.enabled;
    confirmation = command.enabled
      ? "Ich melde mich außerhalb der Ruhezeiten direkt bei Familienanfragen und Antworten. Bei Terminkonflikten oder offenen Aufgaben gebe ich dir höchstens einmal am Tag Bescheid."
      : "Alles klar, proaktive Familienhinweise sind aus.";
  }

  if (expected !== undefined) {
    // Inbound delivery refreshes updated_at. Compare the actual preferences instead.
    // Avoid overwriting changes made after a preview, including on first opt-in.
    const schedules = client.from("wa_proactive_schedules");
    const setting = command.kind === "weekly"
      ? { weekly_enabled: command.enabled, weekly_day: base.weekly_day, weekly_time: base.weekly_time }
      : command.kind === "morning"
        ? { morning_enabled: command.enabled, morning_time: base.morning_time }
        : { nudges_enabled: command.enabled };
    const patch = {
      sealed_recipient: base.sealed_recipient,
      last_inbound_at: base.last_inbound_at,
      updated_at: base.updated_at,
      ...setting,
    };
    const result = await (expected === null
      ? schedules.upsert(base, { onConflict: "binding", ignoreDuplicates: true })
      : schedules.update(patch).eq("binding",binding).match(expected))
      .select("binding").maybeSingle();
    if (result.error) throw Error("Proactive schedule save failed");
    if (!result.data) {
      // The write can commit before the job finishes. A retry must then report what this tap did.
      const latest = await client.from("wa_proactive_schedules").select("*").eq("binding", binding).maybeSingle();
      if (latest.error) throw Error("Schedule unavailable");
      const row: Record<string, unknown> | null = latest.data;
      if (!row || !Object.entries(setting).every(([field, value]) => row[field] === value))
        return {private:true, text:receipt?.stale ?? "Deine Einstellungen haben sich geändert. Ich habe sie so gelassen."};
    }
    return {private:true, text:receipt?.saved ?? confirmation};
  }
  const { error } = await client.from("wa_proactive_schedules").upsert(base, { onConflict: "binding" });
  if (error) throw Error("Proactive schedule save failed");
  return { private: true, text: confirmation };
}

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
})).max(25);
export type EligibleSchedule = z.infer<typeof schedulePage>[number];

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
      if (item.kind!=="routine" || addDays(localClock(new Date(item.observed),timezone).day,80)!==day) continue;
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
  const processSchedule = async (raw: EligibleSchedule) => {
    if (!proactiveFeatureEnabled(raw.binding) || !(raw.morning_due || raw.weekly_due || raw.nudge_due)) {
      summary.skipped++;
      return;
    }
    const day = raw.local_day;
    const weekday = new Date(day + "T00:00:00Z").getUTCDay();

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
    const family = to ? await loadFamily(client, config, raw.binding, to, auth).catch(() => undefined) : undefined;
    const calEnabled = calendarReadEnabled(raw.binding);

    const activePlans: BriefingPlan[] = family && learningFeatureEnabled(raw.binding)
      ? plansAt(memory, family.graph, now).slice(0, 3).map(p => ({
          person: family.graph.members.find(m => m.id === p.member)?.name,
          statement: p.statement,
        }))
      : [];

    async function attempt(send: () => Promise<void>) {
      try {
        await send();
      } catch {
        failures++;
      }
    }

    if (raw.morning_due) await attempt(async () => {
      const rules = calEnabled && raw.grants.includes("tasks.read") ? memory.cases?.rules : undefined;
      const nextTitles = rules?.entries.some(r => r.tomorrow && !r.paused)
        ? await briefingCalendar(client, raw.family_id, addDays(day, 1)).then(result => result.entries.map(e => e.title)).catch(() => [])
        : [];
      const items = mergeRoutinesForDay(memory, day, family, now);
      const birthdays: BriefingBirthday[] = family ? birthdaysOnDay(family.graph.members, day) : [];
      const resolveTaskAssignees = (taskIds: readonly string[]) =>
        loadTaskAssignees(client, raw.family_id, taskIds, family?.graph.members);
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
        ? await followUp(addDays(day, -1), reads) : "";
      let text = result.text;
      for (const hint of [review, pending]) {
        if (hint && text.length + hint.length + 2 <= 3800) text += "\n\n" + hint.trim();
      }
      const checkIn = raw.grants.includes("tasks.read") ? caseCheckIn(memory, day) : "";
      if (checkIn.length + text.length <= 4000) text = checkIn + text;
      const notice = text.length <= 3850 && raw.grants.includes("tasks.read")
        ? await monitorHint(client,config,{ binding:raw.binding,actor:auth.actor },now) : "";
      const outcome = await sendProactiveItem(client, config, raw, to, "morning", day, notice + text, now, sender, await suggest("morning"));
      if (outcome !== "skipped") {
        summary.morning++;
        if (outcome === "whatsapp_template") summary.templates++;
        if (outcome === "push") summary.pushFallback++;
      } else {
        summary.skipped++;
      }
    });

    if (raw.weekly_due) await attempt(async () => {
      const startDay = weekday === 0 ? addDays(day, 1) : day;
      const endDay = addDays(startDay, 6);
      const routinesByDay: Record<string, string[]> = {};
      const birthdaysByDay: Record<string, BriefingBirthday[]> = {};
      for (let i = 0; i < 7; i++) {
        const d = addDays(startDay, i);
        routinesByDay[d] = mergeRoutinesForDay(memory, d, family, now);
        if (family) birthdaysByDay[d] = birthdaysOnDay(family.graph.members, d);
      }
      const resolveTaskAssignees = (taskIds: readonly string[]) =>
        loadTaskAssignees(client, raw.family_id, taskIds, family?.graph.members);
      const result = await weeklyBriefing(
        startDay,
        endDay,
        reads,
        routinesByDay,
        calEnabled ? () => weeklyCalendarEntries(client, raw.family_id, startDay, endDay) : undefined,
        { birthdaysByDay, plans: activePlans, resolveTaskAssignees },
        prefs,
      );
      const outcome = await sendProactiveItem(client, config, raw, to, "weekly", day, result.text, now, sender);
      if (outcome !== "skipped") {
        summary.weekly++;
        if (outcome === "whatsapp_template") summary.templates++;
        if (outcome === "push") summary.pushFallback++;
      } else {
        summary.skipped++;
      }
    });

    if (raw.nudge_due) await attempt(async () => {
      const items = mergeRoutinesForDay(memory, day, family, now);
      const urgentOnly = mode === "active" && advisor?.level === "timely";
      const urgent = await suggest("nudge");
      const hint = urgentOnly ? "" : await watchHint(
        day,
        reads,
        items,
        now,
        calEnabled ? () => briefingCalendar(client, raw.family_id, day) : undefined,
        localClock(now, raw.timezone).hour >= 15,
      );
      if (hint || urgent) {
        const outcome = await sendProactiveItem(client, config, raw, to, "nudge", day, hint ?? "", now, sender, urgent);
        if (outcome !== "skipped") {
          summary.nudges++;
          if (outcome === "whatsapp_template") summary.templates++;
          if (outcome === "push") summary.pushFallback++;
        } else {
          summary.skipped++;
        }
      } else {
        summary.skipped++;
      }
    });
  };

  let after: string | undefined;
  for (;;) {
    let rows: EligibleSchedule[];
    try {
      const page = await client.rpc("wa_proactive_page", { p_after: after });
      if (page.error) throw Error("Schedule lookup failed");
      rows = schedulePage.parse(page.data);
      let previous = after ?? "";
      for (const row of rows) {
        if (row.binding <= previous) throw Error("Invalid schedule cursor");
        previous = row.binding;
      }
    } catch {
      failures++;
      break;
    }
    for (let i = 0; i < rows.length; i += 5) {
      const results = await Promise.allSettled(rows.slice(i, i + 5).map(processSchedule));
      failures += results.filter(result => result.status === "rejected").length;
    }
    if (rows.length < 25) break;
    after = rows[rows.length - 1].binding;
  }
  if (failures) console.warn("whatsapp.proactive_failed", { failures });
  return { ...summary, ...(failures ? { failures } : {}) };
}
