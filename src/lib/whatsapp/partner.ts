import "server-only";
import type { Memory } from "@/lib/agent/memory";
import type { Database } from "@/types/database";
import { visibleRequests } from "@/lib/agent/family-requests";
import { proactiveFeatureEnabled } from "@/lib/agent/capabilities";
import type { createClient } from "@/lib/supabase/admin";
import { digest, equals, proactiveTemplates, type Config } from "./config";
import { loadFamily, profilesAllowed } from "./family";
import type { Reply } from "./messages";

type Request = NonNullable<Memory["requests"]>[number];
type Client = ReturnType<typeof createClient>;

export function requestButtons(config: Config, binding: string, r: Request) {
  return ["Ja, mache ich", "Geht nicht"].map((title, i) => ({
    title, id: "partner:" + digest(config, "partner-answer", JSON.stringify([
      binding, r.id, r.created, r.from.actor, r.to.actor, r.text, i,
    ])),
  }));
}

export function removeButton(config: Config, binding: string, r: Request) {
  return { title: "Anfrage entfernen", id: "partner:" + digest(config, "partner-remove",
    JSON.stringify([binding, r.id, r.created, r.from.actor, r.to.actor, r.text])) };
}

export function buttonDecision(config: Config, binding: string, memory: Memory, actor: string, button: string) {
  for (const r of memory.requests ?? []) {
    if (r.from.actor === actor && equals(removeButton(config, binding, r).id, button))
      return { kind: "familyRequest", action: "decide", id: r.id, op: "löschen" } as const;
    if (r.to.actor !== actor || r.answer) continue;
    const index = requestButtons(config, binding, r).findIndex(b => equals(b.id, button));
    if (index >= 0) return { kind: "familyRequest", action: "decide", id: r.id,
      op: index === 0 ? "übernehmen" : "ablehnen" } as const;
  }
}

type Delivery = Database["public"]["Tables"]["wa_partner_outbox"]["Row"];

export function deliveryKey(config: Config, r: Request) {
  return digest(config, "partner-delivery", JSON.stringify([
    r.id, r.created, r.from.actor, r.to.actor, r.text, r.answer ?? null,
  ]));
}

export function statusText(row: Pick<Delivery, "state" | "template"> | null, name: string) {
  if (!row) return "Keine Zustellbestätigung. Bitte frag bei Bedarf selbst nach.";
  if (row.state === "waiting") return "Für den Versand vorgemerkt. Während der Ruhezeit warte ich bis danach.";
  if (row.state === "failed") return "Ich konnte " + name + " über WhatsApp nicht erreichen. Bitte frag direkt nach.";
  if (row.state === "delivered") return row.template
    ? "WhatsApp hat " + name + " nur den Hinweis zum Öffnen zugestellt."
    : "WhatsApp hat die Nachricht an " + name + " zugestellt.";
  if (row.state === "accepted") return (row.template ? "Hinweis zum Öffnen" : "Nachricht") +
    " an WhatsApp übergeben. Zustellung noch nicht bestätigt.";
  return "Die Zustellung ist unklar. Bitte frag direkt nach.";
}

export async function deliveryStatus(client: Client, ticket: string, origin: string, name: string) {
  const { data } = await client.from("wa_partner_outbox").select("state,template")
    .eq("ticket", ticket).eq("origin", origin).maybeSingle();
  return statusText(data, name);
}

// Evaluate local time afresh across DST transitions. Recheck at least once
// per hour in case the recipient changes their preferences in the meantime.
export function nextAttempt(now: Date, current: string, end: string) {
  const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
  const delay = Math.min(60, (minutes(end) - minutes(current) + 1440) % 1440 || 1);
  return new Date(Math.floor(now.getTime() / 60000) * 60000 + delay * 60000).toISOString();
}

// The ticket is a digest of a specific, still-visible request or answer.
// No phone number, request text or family profile is copied into the queue.
async function dispatch(client: Client, config: Config, item: Delivery, now: Date) {
  const { openRecipient, isWithinQuietHours, isSessionWindowOpen, localClock } = await import("./proactive");
  const { deliverWhatsAppMessage } = await import("./worker");
  const { decodeMergedMemory } = await import("./memory");
  const reporting = item.report;
  const binding = reporting ? item.origin : item.destination;
  const adjust = async (patch: Partial<Delivery>) => {
    const { error } = await client.from("wa_partner_outbox").update(patch).eq("ticket", item.ticket)
      .eq("state", item.state).eq("report", reporting);
    if (error) throw Error("Delivery unavailable");
  };
  const cancel = () => adjust(reporting ? { report: false }
    : { state: "failed", report: now.getTime() - Date.parse(item.created_at) > 60000 });
  if (!binding || !proactiveFeatureEnabled(binding)) return cancel();
  const { data: row, error } = await client.from("wa_proactive_current")
    .select("binding,actor_id,family_id,subject_digest,grants,sealed_recipient,quiet_start,quiet_end,timezone,last_inbound_at,family_sealed,updated_at")
    .eq("binding", binding).eq("nudges_enabled", true).maybeSingle();
  if (error) throw Error("Schedule unavailable");
  if (!row?.sealed_recipient || !row.family_sealed) {
    // Learning can hide a schedule briefly. Never change destinations.
    if (!reporting && now.getTime() - Date.parse(item.created_at) < 300000)
      return adjust({ due: new Date(now.getTime()+60000).toISOString() });
    return cancel();
  }
  const to = openRecipient(config, binding, row.sealed_recipient, row.subject_digest);
  if (!to || !profilesAllowed(binding, to)) return cancel();
  if (isWithinQuietHours(now, row.timezone, row.quiet_start, row.quiet_end))
    return adjust({ due: nextAttempt(now, localClock(now, row.timezone).hhmm, row.quiet_end) });

  const family = await loadFamily(client, config, binding, to, { family: row.family_id, actor: row.actor_id, scopes: row.grants });
  if (!family) return cancel();
  const memory = decodeMergedMemory(config, "", row.family_id, { sealed: null, family_sealed: row.family_sealed });
  const r = visibleRequests(memory, family.graph, now).find(request => deliveryKey(config, request) === item.ticket);
  if (!r) return cancel(); // Deleted, answered, expired or no longer a family member.
  const target = r.answer ? r.from : r.to;
  const author = r.answer ? r.to : r.from;
  if ((reporting ? author : target).actor !== row.actor_id) return cancel();
  const other = family.graph.members.find(m => m.id === (reporting ? target : author).member);
  if (!other) return cancel();
  const name = other.name.slice(0, 70);
  const template = process.env.WHATSAPP_TEMPLATE_FAMILY_REQUEST?.trim();
  const useTemplate = (!reporting && item.template) || !isSessionWindowOpen(row.last_inbound_at, now);
  if (useTemplate && (reporting || !template)) return cancel();
  const { data: won, error: lost } = await client.rpc("wa_partner_claim", {
    ticket_key: item.ticket, reporting, cipher: row.family_sealed, version_at: row.updated_at, use_template: useTemplate,
  });
  if (lost) throw Error("Delivery reservation unavailable");
  if (!won) return adjust({ due: new Date(now.getTime()+60000).toISOString() });

  if (reporting) {
    await deliverWhatsAppMessage(config, to, { private: true, text: statusText(item, name) + "\n„" + r.text + "“" });
    return;
  }
  const message: Reply = r.answer
    ? { private: true, text: name + (r.answer === "accepted" ? " hat zugesagt." : " kann leider nicht.") + "\n„" + r.text + "“" }
    : { private: true, text: name + " fragt dich\n„" + r.text + "“\nKannst du das übernehmen?",
        buttons: requestButtons(config, binding, r) };
  const send = (generic: boolean) => deliverWhatsAppMessage(config, to, generic
    ? { private: true, text: "", template: { name: template!, language: proactiveTemplates().language, params: [] } }
    : message, undefined, item.ticket);
  const result = await send(useTemplate);
  if (!useTemplate && !result.ok && !result.uncertain && result.outsideWindow && template) {
    // Meta definitively rejected the session message. Re-authorize the
    // generic invitation through the normal queue, including quiet hours.
    const { error } = await client.from("wa_partner_outbox").update({ template: true, state: "waiting" })
      .eq("ticket", item.ticket).eq("state", "sending");
    if (error) throw Error("Template handoff unavailable");
    return;
  }
  const patch = result.ok ? { state: "accepted" as const, sent_digest: result.sentDigest }
    : { state: result.uncertain ? "unknown" as const : "failed" as const, report: !result.uncertain };
  // An early, verified delivery receipt wins over this HTTP response.
  const saved = await client.from("wa_partner_outbox").update(patch).eq("ticket", item.ticket).eq("state", "sending");
  if (saved.error) throw Error("Delivery checkpoint unavailable");
}

export async function drainPartnerNotices(client: Client, config: Config, ticket?: string) {
  const now = new Date();
  let query = client.from("wa_partner_outbox").select("*").lte("due", now.toISOString())
    .gt("created_at", new Date(now.getTime() - 86400000).toISOString()).or("state.eq.waiting,report.eq.true");
  if (ticket) query = query.eq("ticket", ticket);
  const { data, error } = await query.order("due").limit(8);
  if (error) throw Error("Partner queue unavailable");
  await Promise.all((data ?? []).map(item => dispatch(client, config, item, now)
    .catch(() => console.warn("whatsapp.request_notification_failed"))));
}
