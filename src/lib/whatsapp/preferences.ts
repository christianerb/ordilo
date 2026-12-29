import { cardCopy, fillCopy } from "@/lib/agent/card-copy";
import "server-only";

import type { z } from "zod";
import { scheduleSnapshot, pendingPreference } from "@/lib/agent/contracts";
import type { ProactiveCommand } from "./proactive";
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
const token = (config: Config, event: string, yes: boolean) =>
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
      { title, id: token(config, job.event_key, true) },
      { title: cancel, id: token(config, job.event_key, false) },
    ],
    refs: {
      visible: [],
      more: false,
      filter: { match: null, from: null, through: null },
      preference: pendingPreference.parse({ action, expires, language }),
    },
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
    (e.correctedFrom ? l.corrected : l.asOf) +
    " " +
    day(e.recorded) +
    " · " +
    l.until +
    " " +
    day(e.expires) +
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
  if (equals(msg.button, token(config, quoted.data.source, false))) {
    const { action } = pending;
    const ui =
      action.kind === "episode"
        ? await cardCopy("timeline", action.language)
        : action.kind === "familyNote"
          ? await cardCopy("notes", action.language)
        : await cardCopy("schedule", pending.language);
    return message(ui.labels.cancelled);
  }
  if (!equals(msg.button, token(config, quoted.data.source, true))) return stale;
  const { action } = pending;
  if (action.kind === "familyNote") {
    const { confirmFamilyNote } = await import("./family-notes");
    return confirmFamilyNote(client, config, job, auth, msg, action, pending.expires);
  }
  const { data, error } = await client.rpc("wa_memory_read", lease);
  if (error || !data) return stale;
  if (action.kind !== "episode") {
    if (!proactiveFeatureEnabled(job.binding)) return stale;
    const { handleProactiveCommand } = await import("./proactive");
    const ui = await cardCopy("schedule", pending.language);
    if (Date.parse(pending.expires) <= Date.now()) return stale;
    return handleProactiveCommand(
      client,
      config,
      job.binding,
      msg.to,
      job.received_at,
      action,
      action.expected,
      ui.locale === "de" ? undefined : ui.labels,
    );
  }
  if (action.next && action.next.source !== quoted.data.source) return stale;
  const key = memoryKey(job.binding, auth);
  const personal = decodePersonalBlob(config, key, data.sealed);
  const episodes = applyEpisode(action, personal?.episodes ?? [], data.revision ?? null, new Date());
  if (!episodes) return stale;
  const { labels: l } = await cardCopy("timeline", action.language);
  if (Date.parse(pending.expires) <= Date.now()) return stale;
  // Preserve legacy unsplit records exactly. No family field or family
  // revision is provided to this compare-and-swap.
  const sealed_value = seal(config, key, {
    ...(personal ?? { version: 1 }),
    episodes,
  });
  if (sealed_value.length > 8192) return message(l.full);
  const content = seal(config, "outbox:" + job.event_key, {
    ...message(action.next ? l.saved : l.removed),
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
  cmd: Exclude<ProactiveCommand, { kind: "status" }>,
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
  const { scheduleDefaults } = await import("./proactive");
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
  const day =
    action.kind === "weekly"
      ? new Intl.DateTimeFormat(locale, {
          weekday: "long",
          timeZone: "UTC",
        }).format(Date.UTC(2026, 0, 4 + action.day))
      : "";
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
