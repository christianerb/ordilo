import { cardCopy, fillCopy } from "@/lib/agent/card-copy";
import "server-only";
import { berlinDay } from "@/lib/berlin-date";
import { changeAdvisor } from "@/lib/agent/initiative-preferences";
import { initiativeMode } from "@/lib/agent/capabilities";

import type { z } from "zod";
import { scheduleSnapshot, pendingPreference, responseStyle, type ResponseStyle } from "@/lib/agent/contracts";
import type { ProactiveCommandDecision } from "@/lib/agent/assistant";
import { saveSchedule, scheduleDefaults, weekdayLabel } from "./proactive-schedule";
import { conversationalPilot, proactiveFeatureEnabled } from "@/lib/agent/capabilities";

import {
  activeEpisodes,
  applyEpisode,
  prepareEpisode,
  type Episode,
  type EpisodeQuery,
} from "@/lib/agent/episodes";
import type { createClient } from "@/lib/supabase/admin";
import { digest, equals, seal, type Config } from "./config";
import { readPreference } from "./context";
import { decodePersonalBlob, memoryKey } from "./memory";
import type { Inbound, Reply } from "./messages";

export type Client = ReturnType<typeof createClient>;
export type Job = {
  id: number;
  lease: string;
  binding: string;
  event_key: string;
  received_at: string;
};
export type Auth = { actor: string; family: string; scopes: string[] };
type Action = z.infer<typeof pendingPreference>["action"];
export const message = (text: string): Reply => ({
  private: true,
  personalLookup: true,
  text,
});
export const stale = message("Diese Auswahl ist nicht mehr aktuell. Ich habe nichts geändert.");
export const preferenceToken = (config: Config, event: string, yes: boolean | "private") =>
  "preference:" + digest(config, "private-preference", JSON.stringify([event, yes]));
export function allowed(job: Job, auth: Auth, msg: Inbound) {
  return (
    !msg.afterFile &&
    !msg.part &&
    !msg.forwarded &&
    !msg.run &&
    !msg.voice &&
    !msg.media &&
    auth.scopes.includes("tasks.read") &&
    conversationalPilot(job.binding, msg.to)
  );
}
export function preview(
  config: Config,
  job: Job,
  action: Action,
  text: string,
  title: string,
  cancel: string,
  language?: string,
  deadline?: string,
): Reply {
  const expires = new Date(Math.min(Date.now() + 600000, deadline ? Date.parse(deadline) : Infinity)).toISOString();
  return {
    ...message(text),
    conversational: true,
    expires,
    buttons: [
      { title, id: preferenceToken(config, job.event_key, true) },
      { title: cancel, id: preferenceToken(config, job.event_key, false) },
    ],
    refs: {
      visible: [],
      more: false,
      filter: { match: null, from: null, through: null },
      preference: pendingPreference.parse({ action, expires, language }),
    },
  };
}

export async function proposeStyle(client: Client, config: Config, job: Job, auth: Auth,
  msg: Inbound, changes: ResponseStyle, language: string): Promise<Reply> {
  if (!allowed(job, auth, msg) || !auth.scopes.includes("tasks.propose") || !msg.messageId ||
      msg.command !== "text" || msg.context || msg.fragmentCount) return stale;
  const { tone, length, emoji } = responseStyle.parse(changes);
  if (!tone && !length && !emoji) return stale;
  const { data, error } = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
  if (error || !data) return stale;
  const { labels: l } = await cardCopy("style", language, auth.actor);
  const items = [
    tone && (tone === "default" ? l.usual : l[tone]),
    length && (length === "default" ? l.normal : l.short),
    emoji && (emoji === "default" ? l.automatic : l[emoji]),
  ].filter(Boolean);
  return {
    ...preview(config, job, { kind: "style", changes, expected: data.revision ?? null },
      [l.preview, ...items].join("\n"), l.save, l.cancel, language),
    memoryRevision: data.revision ?? undefined,
  };
}

export async function timeline(
  client: Client,
  config: Config,
  job: Job,
  auth: Auth,
  msg: Inbound,
  request: EpisodeQuery,
): Promise<Reply> {
  if (
    request.permission !== "explicit" ||
    !allowed(job, auth, msg) ||
    !msg.messageId ||
    msg.command !== "text" ||
    msg.context
  )
    return stale;
  const { data, error } = await client.rpc("wa_memory_read", {
    job: job.id,
    claim: job.lease,
  });
  if (error || !data) return stale;
  const personal = decodePersonalBlob(config, memoryKey(job.binding, auth), data.sealed);
  const now = new Date();
  const current = activeEpisodes(personal?.episodes, now);
  const { labels: l, locale } = await cardCopy("timeline", request.language, auth.actor);
  let dates: Intl.DateTimeFormat;
  try {
    dates = new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeZone: "Europe/Berlin",
    });
  } catch {
    return stale;
  }
  const day = (at: string) => dates.format(new Date(at));
  const line = (e: Episode) =>
    l[e.category] +
    " · " +
    fillCopy(e.correctedFrom ? l.corrected : l.asOf, { date: day(e.recorded) }) +
    " · " +
    fillCopy(l.until, { date: day(e.expires) }) +
    "\n" +
    e.text;
  const result = (text: string): Reply => ({
    ...message(text),
    conversational: true,
    memoryRevision: data.revision ?? undefined,
    expires: new Date(
      Math.min(Date.now() + 180000, ...current.map((entry) => Date.parse(entry.expires))),
    ).toISOString(),
  });
  if (request.action === "list" && (request.text || request.days || request.anchor)) return stale;
  if (request.action === "list")
    return result(current.length ? [l.own, ...current.reverse().map(line)].join("\n\n") : l.missing);
  const draft = prepareEpisode(request, msg.text, current, data.revision ?? null, job.event_key, now);
  if (draft.error) return result(l[draft.error]);
  if (draft.found) return result(line(draft.found));
  const { change, prior } = draft;
  if (!auth.scopes.includes("tasks.propose")) return stale;
  const title = !change.next ? l.remove : prior ? l.replace : l.save;
  const note = [l.own + " · " + title + "?", prior ? line(prior) : "", change.next ? line(change.next) : ""]
    .filter(Boolean)
    .join("\n\n");
  return {
    ...preview(config, job, change, note, title, l.cancel, locale, prior?.expires),
    memoryRevision: data.revision ?? undefined,
  };
}

export async function decidePreference(
  client: Client,
  config: Config,
  job: Job,
  auth: Auth,
  msg: Inbound,
): Promise<Reply | null> {
  if (
    !auth.scopes.includes("tasks.propose") ||
    !allowed(job, auth, msg) ||
    msg.command !== "button" ||
    !msg.context ||
    !msg.button
  )
    return stale;
  const lease = { job: job.id, claim: job.lease };
  const [quoted, latest] = await Promise.all([
    client.rpc("wa_agent_context", {
      ...lease,
      reply_to: digest(config, "sent", msg.context),
    }),
    client.rpc("wa_agent_context", lease),
  ]);
  if (quoted.error || latest.error || !quoted.data || quoted.data.source !== latest.data?.source)
    return stale;
  const pending = readPreference(config, job.binding, auth, quoted.data);
  if (!pending || Date.parse(pending.expires) <= Date.now()) return stale;
  if (equals(msg.button, preferenceToken(config, quoted.data.source, false))) {
    const { action } = pending;
    const ui =
      action.kind === "episode"
        ? await cardCopy("timeline", action.language)
        : action.kind === "familyNote"
          ? await cardCopy("notes", action.language)
        : await cardCopy(action.kind === "style" ? "style" : action.kind === "advisor" ? "advisor" : "schedule", pending.language);
    return message(ui.labels.cancelled);
  }
  const { action } = pending;
  if (action.kind === "familyNote" && action.action === "clear" && action.clearScope === "choose" &&
      equals(msg.button, preferenceToken(config, quoted.data.source, "private"))) {
    const { confirmFamilyNote } = await import("./family-notes");
    return confirmFamilyNote(client, config, job, auth, msg, action, pending.expires, "private");
  }
  if (!equals(msg.button, preferenceToken(config, quoted.data.source, true))) return stale;
  if (action.kind === "familyNote") {
    const { confirmFamilyNote } = await import("./family-notes");
    return confirmFamilyNote(client, config, job, auth, msg, action, pending.expires);
  }
  const { data, error } = await client.rpc("wa_memory_read", lease);
  if (error || !data) return stale;
  if (action.kind !== "episode" && action.kind !== "style" && action.kind !== "advisor") {
    if (!proactiveFeatureEnabled(job.binding)) return stale;
    const ui = await cardCopy("schedule", pending.language);
    if (Date.parse(pending.expires) <= Date.now()) return stale;
    return saveSchedule(
      client,
      config,
      job.binding,
      msg.to,
      job.received_at,
      action,
      ui.locale === "de" ? undefined : ui.labels,
    );
  }
  if (action.expected !== (data.revision ?? null)) return stale;
  const key = memoryKey(job.binding, auth);
  const personal = decodePersonalBlob(config, key, data.sealed);
  // Preserve unsplit records and never supply a shared family revision.
  let savedText: string;
  let full: string;
  const next = { ...(personal ?? { version: 1 as const }) };
  if (action.kind === "advisor") {
    if (!initiativeMode(job.binding) || action.day !== berlinDay(new Date())) return stale;
    const change = changeAdvisor(personal?.advisor, action.request, action.language, action.day);
    if (!change) return stale;
    next.advisor = change.next;
    const { labels } = await cardCopy("advisor", action.language);
    savedText = change.next ? labels.saved : labels.disabled;
    full = labels.full;
  } else if (action.kind === "style") {
    const { tone, length, emoji } = action.changes;
    if (!tone && !length && !emoji) return stale;
    if (tone) next.tone = tone === "default" ? undefined : tone;
    if (length) next.short = length === "short" ? true : undefined;
    if (emoji) next.emojis = emoji === "default" ? undefined : emoji === "allow";
    const { labels } = await cardCopy("style", pending.language);
    savedText = labels.saved;
    full = labels.full;
  } else {
    if (action.next && action.next.source !== quoted.data.source) return stale;
    const episodes = applyEpisode(action, personal?.episodes ?? [], data.revision ?? null, new Date());
    if (!episodes) return stale;
    next.episodes = episodes;
    const { labels } = await cardCopy("timeline", action.language);
    savedText = action.next ? labels.saved : labels.removed;
    full = labels.full;
  }
  if (Date.parse(pending.expires) <= Date.now()) return stale;
  const sealed_value = seal(config, key, next);
  if (sealed_value.length > 8192) return message(full);
  const content = seal(config, "outbox:" + job.event_key, {
    ...message(savedText),
    to: msg.to,
  });
  const saved = await client.rpc("wa_memory_save", {
    ...lease,
    expected: action.expected,
    sealed_value,
    content,
    update_family: false,
  });
  if (saved.error) throw Error("Timeline checkpoint unavailable");
  return saved.data ? null : stale;
}

export async function proposeSchedule(
  client: Client,
  config: Config,
  job: Job,
  auth: Auth,
  msg: Inbound,
  cmd: Exclude<ProactiveCommandDecision, { kind: "status" }>,
  language?: string,
  transcribed = false,
): Promise<Reply> {
  if (
    !allowed(job, auth, msg) ||
    !auth.scopes.includes("tasks.propose") ||
    !proactiveFeatureEnabled(job.binding) ||
    msg.context ||
    msg.command !== "text" ||
    (!msg.messageId && !transcribed)
  )
    return stale;
  const consent = await client.rpc("wa_memory_read", {
    job: job.id,
    claim: job.lease,
  });
  if (consent.error || !consent.data) return stale;
  const { data, error } = await client
    .from("wa_proactive_schedules")
    .select("morning_enabled,morning_time,weekly_enabled,weekly_time,weekly_day,nudges_enabled,timezone")
    .eq("binding", job.binding)
    .maybeSingle();
  if (error) return stale;
  const expected = scheduleSnapshot.nullable().parse(data);
  const action =
    cmd.kind === "weekly"
      ? {
          ...cmd,
          time: cmd.time ?? data?.weekly_time ?? scheduleDefaults.weekly_time,
          day: cmd.day ?? data?.weekly_day ?? scheduleDefaults.weekly_day,
          expected,
        }
      : cmd.kind === "morning"
        ? { ...cmd, time: cmd.time ?? data?.morning_time ?? scheduleDefaults.morning_time, expected }
        : { ...cmd, expected };
  const timezone = expected?.timezone ?? "Europe/Berlin";
  const { labels: l, locale } = await cardCopy("schedule", language, auth.actor);
  const day = action.kind === "weekly" ? weekdayLabel(locale, action.day) : "";
  const template = cmd.enabled ? l[cmd.kind] : l[`${cmd.kind}Off`];
  const review = preview(
    config,
    job,
    action,
    fillCopy(template, {
      day,
      time: action.kind === "nudges" ? "" : action.time,
      zone: timezone,
    }),
    cmd.enabled ? l.enable : l.disable,
    l.cancel,
    locale,
  );
  return { ...review, memoryRevision: consent.data.revision ?? undefined };
}
