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

type Client = ReturnType<typeof createClient>;
type Job = { id: number; lease: string; binding: string; event_key: string; received_at: string };
type Auth = { actor: string; family: string; scopes: string[] };
type Action = z.infer<typeof pendingPreference>["action"];
const message = (text: string): Reply => ({ private: true, personalLookup: true, text });
const stale = message("Diese Auswahl ist nicht mehr aktuell. Ich habe nichts geändert.");
const token = (config: Config, event: string, yes: boolean) =>
  "preference:" + digest(config, "private-preference", JSON.stringify([event, yes]));
function allowed(job: Job, auth: Auth, msg: Inbound) {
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
const de = {
  experience: "Erlebnis",
  decision: "Entschieden",
  open: "Noch offen",
  preference: "Vorliebe",
  fact: "Angabe",
  own: "Nur für dich in diesem Chat",
  save: "Speichern",
  replace: "Ersetzen",
  remove: "Löschen",
  cancel: "Verwerfen",
  saved: "Gespeichert.",
  removed: "Eintrag gelöscht.",
  until: "bis",
  asOf: "Von dir am",
  corrected: "Korrigiert am",
  missing: "Dazu finde ich keinen Eintrag.",
  ambiguous: "Welchen Eintrag meinst du genau?",
  anchor: "Nenn mir ein Stichwort aus deinem Eintrag.",
  unsafe: "Schick einen kurzen eigenen Satz ohne Kontaktdaten oder Geheimnisse.",
  full: "Dein persönlicher Speicher ist voll. Lösche zuerst einen alten Eintrag.",
  duplicate: "Das steht schon in deinem Verlauf.",
};
function preview(
  config: Config,
  job: Job,
  action: Action,
  text: string,
  title: string,
  cancel: string,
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
      preference: pendingPreference.parse({ action, expires }),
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
  const { data, error } = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
  if (error || !data) return stale;
  const personal = decodePersonalBlob(config, memoryKey(job.binding, auth), data.sealed);
  const now = new Date();
  const current = activeEpisodes(personal?.episodes, now);
  const l = de;
  let dates: Intl.DateTimeFormat;
  try {
    dates = new Intl.DateTimeFormat(request.language, { dateStyle: "medium", timeZone: "Europe/Berlin" });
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
    ...preview(config, job, change, note, title, l.cancel, prior?.expires),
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
    client.rpc("wa_agent_context", { ...lease, reply_to: digest(config, "sent", msg.context) }),
    client.rpc("wa_agent_context", lease),
  ]);
  if (quoted.error || latest.error || !quoted.data || quoted.data.source !== latest.data?.source)
    return stale;
  const pending = readPreference(config, job.binding, auth, quoted.data);
  if (!pending || Date.parse(pending.expires) <= Date.now()) return stale;
  if (equals(msg.button, token(config, quoted.data.source, false)))
    return message("Ich habe nichts geändert.");
  if (!equals(msg.button, token(config, quoted.data.source, true))) return stale;
  const { action } = pending;
  const { data, error } = await client.rpc("wa_memory_read", lease);
  if (error || !data) return stale;
  if (action.kind !== "episode") {
    if (!proactiveFeatureEnabled(job.binding)) return stale;
    const { handleProactiveCommand } = await import("./proactive");
    return handleProactiveCommand(
      client,
      config,
      job.binding,
      msg.to,
      job.received_at,
      action,
      action.expected,
    );
  }
  if (action.next && action.next.source !== quoted.data.source) return stale;
  const key = memoryKey(job.binding, auth);
  const personal = decodePersonalBlob(config, key, data.sealed);
  const episodes = applyEpisode(action, personal?.episodes ?? [], data.revision ?? null, new Date());
  if (!episodes) return stale;
  const l = de;
  // Preserve legacy unsplit records exactly. No family field or family
  // revision is provided to this compare-and-swap.
  const sealed_value = seal(config, key, { ...(personal ?? { version: 1 }), episodes });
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
): Promise<Reply> {
  if (
    !allowed(job, auth, msg) ||
    !auth.scopes.includes("tasks.propose") ||
    !proactiveFeatureEnabled(job.binding) ||
    msg.context ||
    msg.command !== "text" ||
    !msg.messageId
  )
    return stale;
  const consent = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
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
          time: cmd.time ?? data?.weekly_time ?? "18:00",
          day: cmd.day ?? data?.weekly_day ?? 0,
          expected,
        }
      : cmd.kind === "morning"
        ? { ...cmd, time: cmd.time ?? data?.morning_time ?? "07:30", expected }
        : { ...cmd, expected };
  const timezone = expected?.timezone ?? "Europe/Berlin";
  const when =
    action.kind === "weekly"
      ? new Intl.DateTimeFormat("de", { weekday: "long", timeZone: "UTC" }).format(
          Date.UTC(2026, 0, 4 + action.day),
        ) +
        " um " +
        action.time +
        " Uhr (" +
        timezone +
        ")"
      : action.kind === "morning"
        ? "jeden Morgen um " + action.time + " Uhr (" + timezone + ")"
        : "bei Familienanfragen und höchstens einmal am Tag bei offenen Aufgaben oder Terminkonflikten";
  const what =
    action.kind === "weekly"
      ? "den Wochenüberblick"
      : action.kind === "morning"
        ? "das Morgenbriefing"
        : "die Familienhinweise";
  const review = preview(
    config,
    job,
    action,
    cmd.enabled ? "Soll ich dir " + what + " " + when + " schicken?" : "Soll ich " + what + " ausschalten?",
    cmd.enabled ? "Einschalten" : "Ausschalten",
    "So lassen",
  );
  return { ...review, memoryRevision: consent.data.revision ?? undefined };
}
