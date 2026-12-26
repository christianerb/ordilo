import "server-only";
import { z } from "zod";
import { calendarReadEnabled, conversationalPilot } from "@/lib/agent/capabilities";
import { exchange, grantLabel, provider } from "@/lib/personal-sources/oauth";
import { personalRequest, readSource } from "@/lib/personal-sources/read";
import { phoneAgenda, phoneConfig, phoneLabel } from "@/lib/personal-sources/iphone";
import type { Source } from "@/lib/personal-sources/catalog";
import type { createClient } from "@/lib/supabase/admin";
import { open, seal } from "./config";
import type { Inbound, Reply } from "./messages";
import { settingsUrl } from "./week";

type Client = ReturnType<typeof createClient>;
type Job = { id: number; lease: string; binding: string | null };
type Access = { actor: string; scopes: readonly string[] };
type Reference = { source: Source | "apple-calendar"; revision: string };

async function permitted(client: Client, job: Job, to: string, source: Reference["source"]) {
  if (!job.binding || !(source === "apple-calendar" ? phoneConfig() : provider(source)) || !conversationalPilot(job.binding, to) ||
      (source.endsWith("-calendar") && !calendarReadEnabled(job.binding))) return false;
  const consent = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
  return Boolean(!consent.error && consent.data);
}

export async function sourceStillLinked(client: Client, job: Job, to: string, ref: Reference) {
  if (!job.binding || !await permitted(client, job, to, ref.source)) return false;
  const { data, error } = await client.from("wa_personal_sources").select("revision")
    .eq("binding", job.binding).eq("source", ref.source).eq("revision", ref.revision).not("sealed", "is", null).maybeSingle();
  return !error && data?.revision === ref.revision;
}

export async function personalSourceReply(client: Client, job: Job, auth: Access, msg: Inbound): Promise<Reply | undefined> {
  if (msg.command !== "text" || msg.afterFile || msg.part || msg.run) return;
  const request = personalRequest(msg.text);
  if (!request) return;
  const { source, tomorrow } = request;
  const info = (text: string): Reply => ({ private: true, personalLookup: true, text });
  const denied = info("Prüfe die Freigabe für dein Konto in Ordilo. " + settingsUrl);
  if (msg.forwarded || msg.context || !msg.messageId) return info("Schreib mir diese Anfrage direkt als Text.");
  if (!job.binding || !auth.scopes.includes("tasks.read") || !await permitted(client, job, msg.to, source)) return denied;
  const binding = job.binding;
  try {
    const { data, error } = await client.from("wa_personal_sources").select("sealed,revision")
      .eq("binding", binding).eq("source", source).maybeSingle();
    if (error || !data?.sealed) return source === "apple-calendar" ? info("Verbinde deinen Kalender in den WhatsApp-Einstellungen der Ordilo-App auf dem iPhone.") : denied;
    if (source === "apple-calendar") {
      const config = phoneConfig();
      if (!config) return denied;
      const snapshot = open(config, phoneLabel(auth.actor, binding), data.sealed);
      const text = phoneAgenda(snapshot, tomorrow, Date.now());
      return { ...info(text), sourceRead: { source, revision: data.revision }, expires: new Date(Date.now() + 120000).toISOString() };
    }
    const config = provider(source);
    if (!config) return denied;
    const label = grantLabel(auth.actor, binding, source);
    const grant = z.object({ refresh: z.string().min(1) }).parse(open(config, label, data.sealed));
    const tokens = await exchange(config, grant);
    const ref = { source, revision: data.revision };
    if (tokens.refresh_token && tokens.refresh_token !== grant.refresh) {
      // Rotation must never resurrect a removed or replaced account.
      const current = await client.from("wa_personal_sources")
        .update({ sealed: seal(config, label, { refresh: tokens.refresh_token }) })
        .eq("binding", binding).eq("source", source).eq("revision", data.revision).select("revision").maybeSingle();
      if (current.error || !current.data) return denied;
    }
    if (!await sourceStillLinked(client, job, msg.to, ref)) return denied;
    const text = await readSource(source, tokens.access_token, tomorrow, new Date());
    return { ...info(text), sourceRead: ref, expires: new Date(Date.now() + 120000).toISOString() };
  } catch {
    return info("Ich konnte dein Konto gerade nicht lesen. Versuch es noch einmal oder verbinde es in Ordilo neu.");
  }
}
