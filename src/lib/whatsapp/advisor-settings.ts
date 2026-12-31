import "server-only";
import { berlinDay } from "@/lib/berlin-date";
import { cardCopy, fillCopy } from "@/lib/agent/card-copy";
import { initiativeMode } from "@/lib/agent/capabilities";
import { changeAdvisor, pruneSettings, validAdvisorRequest, type AdvisorRequest } from "@/lib/agent/initiative-preferences";
import type { Config } from "./config";
import type { Inbound, Reply } from "./messages";
import { decodePersonalBlob, memoryKey } from "./memory";
import { allowed, message, preview, stale, type Auth, type Client, type Job } from "./preferences";

export async function proposeAdvisor(client: Client, config: Config, job: Job, auth: Auth,
  msg: Inbound, request: AdvisorRequest, language: string): Promise<Reply> {
  const phase = initiativeMode(job.binding);
  if (!phase || !allowed(job, auth, msg) || !auth.scopes.includes("tasks.propose") ||
      !msg.messageId || msg.command !== "text" || msg.context || msg.fragmentCount ||
      !validAdvisorRequest(request, msg.text)) return stale;

  const { data, error } = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
  if (error || !data) return stale;
  const day = berlinDay(new Date());
  const before = decodePersonalBlob(config, memoryKey(job.binding, auth), data.sealed)?.advisor;
  const current = before && pruneSettings(before, day);
  const { labels: l } = await cardCopy("advisor", language, auth.actor);
  const { operation, source, subject, date } = request;
  const scope = phase === "shadow" ? l.shadow : phase === "briefing" ? l.limited : "";
  const period = (start: string, end: string) => fillCopy(l.period, { start, end });
  const reply = (text: string): Reply => ({
    ...message(text), conversational: true, memoryRevision: data.revision ?? undefined,
    expires: new Date(Date.now() + 180000).toISOString(),
  });
  if (operation === "status") {
    if (!current) return reply(l.disabled);
    return reply([
      l.status, current.suspended ? l.disabled : current.level === "timely" ? l.urgent : l.digest, scope,
      ...(["tasks", "calendar", "documents"] as const).filter(key => current[key]).map(key => l[key]),
      ...current.items.map(item => item.subject + "\n" + period(item.review, item.expires)),
      ...current.pauses.map(p => (p.subject ?? l.all) + " · " + fillCopy(l.paused, { date: p.through })),
      ...(current.priority.length ? [l.preferred, ...current.priority] : []),
    ].filter(Boolean).join("\n"));
  }
  const change = changeAdvisor(current, request, language, day);
  if (!change) return current ? stale : reply(l.setup);
  const text = [
    operation === "pause" && date ? fillCopy(l.pause, { date }) : l[operation],
    source && l[source], change.preview ?? (operation === "pause" && !subject ? l.all : ""),
    change.review && change.expires && period(change.review, change.expires),
    (operation === "briefing" || operation === "timely" || operation === "allow") && l.disclosure,
    operation !== "off" && scope,
  ].filter(Boolean).join("\n");
  return {
    ...preview(config, job, { kind: "advisor", expected: data.revision ?? null,
      request, day, language }, text, l.save, l.cancel, language),
    memoryRevision: data.revision ?? undefined,
  };
}
