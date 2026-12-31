import "server-only";
import type { Memory } from "@/lib/agent/memory";
import type { Database } from "@/types/database";
import { askedOn, noticeParties, visibleRequests } from "@/lib/agent/family-requests";
import { proactiveFeatureEnabled } from "@/lib/agent/capabilities";
import type { createClient } from "@/lib/supabase/admin";
import { digest, equals, proactiveTemplates, type Config } from "./config";
import { loadFamily, profilesAllowed } from "./family";
import type { Reply } from "./messages";

type Request = NonNullable<Memory["requests"]>[number];
type Client = ReturnType<typeof createClient>;

export function requestButtons(config: Config, binding: string, r: Request) {
  return [r.handoff ? "Übergabe prüfen" : "Ja, mache ich", "Geht nicht"].map((title, i) => ({
    title, id: "partner:" + digest(config, "partner-answer", JSON.stringify([
      binding, r.id, r.created, r.from.actor, r.to.actor, r.text, i, ...(r.handoff ? [r.handoff.signature] : []),
    ])),
  }));
}

export function removeButton(config: Config, binding: string, r: Request) {
  return { title: r.answer === "accepted" ? "Zurückziehen" : "Anfrage entfernen",
    id: "partner:" + digest(config, "partner-remove", JSON.stringify([binding, r])) };
}

export function transferButton(config: Config, binding: string, r: Request, expires: number) {
  return { title: "Termin übernehmen", id: "partner:" + expires + ":" +
    digest(config, "accept-appointment", JSON.stringify([binding, r, expires])) };
}

export function buttonDecision(config: Config, binding: string, memory: Memory, actor: string, button: string) {
  for (const r of memory.requests ?? []) {
    if (r.withdrawn) continue;
    if ((r.from.actor === actor || (r.to.actor === actor && r.answer === "accepted")) &&
        equals(removeButton(config, binding, r).id, button))
      return { kind: "familyRequest", action: "decide", id: r.id,
        op: r.answer === "accepted" ? "zurückziehen" : "löschen" } as const;
    if (r.to.actor !== actor || r.answer) continue;
    if (r.handoff) {
      const expires = Number(button.split(":")[1]);
      if (Number.isSafeInteger(expires) && expires > Date.now() &&
          equals(transferButton(config, binding, r, expires).id, button))
        return { kind: "familyRequest", action: "decide", id: r.id, op: "confirmHandoff" } as const;
    }
    const index = requestButtons(config, binding, r).findIndex(b => equals(b.id, button));
    if (index >= 0) return { kind: "familyRequest", action: "decide", id: r.id,
      op: index === 0 ? "übernehmen" : "ablehnen" } as const;
  }
}

export function nextRequest(config: Config, binding: string, revision: string | null, id: string) {
  return { title: "Weitere ansehen", id: "partner:" + digest(config, "partner-page",
    JSON.stringify([binding, revision, id])) };
}

type Delivery = Database["public"]["Tables"]["wa_partner_outbox"]["Row"];

export function deliveryKey(config: Config, r: Request) {
  return digest(config, "partner-delivery", JSON.stringify([
    r.id, r.created, r.from.actor, r.to.actor, r.text, r.answer ?? null,
    ...(r.withdrawn ? [r.withdrawn.by, r.withdrawn.at] : []),
    ...(r.handoff ? [r.handoff.signature] : []),
  ]));
}

export function statusText(row: Pick<Delivery, "state" | "template"> | null, name: string) {
  if (row?.state === "waiting") return "Ich schicke die Nachricht noch. In der Ruhezeit warte ich bis danach.";
  if (row?.state === "failed") return "Ich konnte " + name + " über WhatsApp nicht erreichen. Bitte frag direkt nach.";
  if (row?.state === "delivered") return row.template
    ? "WhatsApp hat " + name + " nur den Hinweis zum Öffnen zugestellt."
    : "WhatsApp hat die Nachricht an " + name + " zugestellt.";
  if (row?.state === "accepted") return "Ich habe " + (row.template ? "einen Hinweis zum Öffnen" : "die Nachricht") +
    " geschickt. WhatsApp hat noch nicht bestätigt, dass " + name + " das bekommen hat.";
  return "Ich weiß nicht, ob " + name + " die Nachricht bekommen hat. Bitte frag direkt nach.";
}

export async function deliveryStatus(client: Client, ticket: string, origin: string, name: string) {
  const { data } = await client.from("wa_partner_outbox").select("state,template")
    .eq("ticket", ticket).eq("origin", origin).maybeSingle();
  // While the outcome is unclear a report is still queued. The confirmation
  // stays provisional so the report, not this line, states the result.
  if (data?.state === "sending" || data?.state === "unknown")
    return "Ich bin noch nicht sicher, ob die Nachricht bei " + name +
      " angekommen ist. Ich sage dir Bescheid, sobald ich mehr weiß.";
  return statusText(data, name);
}

const inMinutes = (now: Date, minutes: number) => new Date(now.getTime() + minutes * 60000).toISOString();

// The ticket is a digest of a specific, still-visible request or answer.
// No phone number, request text or family profile is copied into the queue.
async function dispatch(client: Client, config: Config, item: Delivery, now: Date) {
  const { openRecipient, isWithinQuietHours, isSessionWindowOpen, localClock, nextAttempt } = await import("./proactive-schedule");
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
  const postpone = () => adjust({ due: inMinutes(now, 15) });
  const { data: row, error } = await client.from("wa_proactive_current")
    .select("binding,actor_id,family_id,subject_digest,grants,sealed_recipient,quiet_start,quiet_end,timezone,last_inbound_at,family_sealed,updated_at")
    .eq("binding", binding).eq("nudges_enabled", true).maybeSingle();
  if (error) throw Error("Schedule unavailable");
  if (reporting && !row) {
    // Learning hides the schedule while it runs. Only a real opt-out ends the report.
    const own = await client.from("wa_proactive_schedules").select("nudges_enabled").eq("binding", binding).maybeSingle();
    if (own.error) throw Error("Schedule unavailable");
    return own.data?.nudges_enabled ? postpone() : cancel();
  }
  if (!row?.sealed_recipient || !row.family_sealed) {
    // Learning can hide a schedule briefly. Never change destinations.
    if (!reporting && now.getTime() - Date.parse(item.created_at) < 300000)
      return adjust({ due: inMinutes(now, 1) });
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
  const { target, author } = noticeParties(r);
  if ((reporting ? author : target).actor !== row.actor_id) return cancel();
  const other = family.graph.members.find(m => m.id === (reporting ? target : author).member);
  if (!other) return cancel();
  const name = other.name.slice(0, 70);
  const template = process.env.WHATSAPP_TEMPLATE_FAMILY_REQUEST?.trim();
  const useTemplate = (!reporting && item.template) || !isSessionWindowOpen(row.last_inbound_at, now);
  // Bad news waits until the sender writes again. A plain success does not need to.
  if (useTemplate && reporting && item.state !== "delivered") return postpone();
  if (useTemplate && (reporting || !template)) return cancel();
  // The quoted words may say "morgen". On a later day they only make sense with the asking date.
  const asked = localClock(new Date(r.created), row.timezone).day !== localClock(now, row.timezone).day
    ? askedOn(r.created, row.timezone) : undefined;
  const quote = "\n„" + r.text + "“";
  const datedQuote = (asked ? "\nFrage vom " + asked : "") + quote;
  const { data: won, error: lost } = await client.rpc("wa_partner_claim", {
    ticket_key: item.ticket, reporting, cipher: row.family_sealed, version_at: row.updated_at, use_template: useTemplate,
    ...(reporting && { outcome: item.state }),
  });
  if (lost) throw Error("Delivery reservation unavailable");
  if (!won) return adjust({ due: inMinutes(now, 1) });

  if (reporting) {
    // A receipt may have arrived since the claim. It brings its own report,
    // which another worker may already have taken.
    const latest = await client.from("wa_partner_outbox").select("state,template")
      .eq("ticket", item.ticket).maybeSingle();
    if (!latest.error && latest.data?.state !== item.state) return;
    await deliverWhatsAppMessage(config, to, { private: true, text: statusText(latest.data ?? item, name) + datedQuote });
    return;
  }
  const message: Reply = r.withdrawn
    ? { private: true, text: name + " hat die Absprache zurückgezogen. Bitte klärt neu, wer übernimmt." +
      (r.handoff ? " Der Kalender wurde nicht geändert." : "") + datedQuote }
    : r.answer
    ? { private: true, text: name + (r.answer === "accepted" ? (r.handoff ? " hat den Termin im Kalender übernommen." : " hat zugesagt.") : " kann leider nicht.") + datedQuote }
    : { private: true, text: name + (asked ? " hat dich am " + asked + ", gefragt" : " fragt dich") + quote + "\nKannst du das übernehmen?",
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
  // After an unclear send, give Meta's receipt time to settle it before telling the sender.
  const patch = result.ok ? { state: "accepted" as const, sent_digest: result.sentDigest }
    : result.uncertain ? { state: "unknown" as const, report: true, due: inMinutes(new Date(), 10) }
    : { state: "failed" as const, report: true };
  // An early, verified delivery receipt wins over this HTTP response.
  const saved = await client.from("wa_partner_outbox").update(patch).eq("ticket", item.ticket).eq("state", "sending");
  if (saved.error) throw Error("Delivery checkpoint unavailable");
}

export async function drainPartnerNotices(client: Client, config: Config, ticket?: string) {
  const now = new Date();
  let query = client.from("wa_partner_outbox").select("*").lte("due", now.toISOString())
    .gt("created_at", inMinutes(now, -48 * 60))
    .or(`and(state.eq.waiting,created_at.gt."${inMinutes(now, -24 * 60)}"),report.eq.true`);
  if (ticket) query = query.eq("ticket", ticket);
  const { data, error } = await query.order("due").limit(8);
  if (error) throw Error("Partner queue unavailable");
  await Promise.all((data ?? []).map(item => dispatch(client, config, item, now).catch(async () => {
    console.warn("whatsapp.request_notification_failed");
    // Back off with age so failing rows cannot occupy the queue. A claimed row no longer matches.
    const age = now.getTime() - Date.parse(item.created_at);
    await client.from("wa_partner_outbox").update({ due: inMinutes(now, Math.min(15, Math.max(1, Math.ceil(age / 600000)))) })
      .eq("ticket", item.ticket).eq("state", item.state).eq("report", item.report);
  })));
}
