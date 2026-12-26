import "server-only";
import type { Memory } from "@/lib/agent/memory";
import type { FamilyGraph } from "@/lib/agent/family-graph";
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

// Called only by the winner of the atomic family-memory + outbox checkpoint.
// Never retry a send with an unknown outcome or use the request author's number.
export async function notifyPartner(client: Client, config: Config, family: string, r: Request, cipher: string) {
  const { openRecipient, isWithinQuietHours, isSessionWindowOpen } = await import("./proactive");
  const { deliverWhatsAppMessage } = await import("./worker");
  const target = r.answer ? r.from : r.to;
  const author = r.answer ? r.to : r.from;
  const { data: row, error } = await client.from("wa_proactive_current")
    .select("binding,subject_digest,grants,sealed_recipient,quiet_start,quiet_end,timezone,last_inbound_at,family_sealed")
    .eq("actor_id", target.actor).eq("family_id", family).eq("nudges_enabled", true).maybeSingle();
  if (error || !row?.sealed_recipient || row.family_sealed !== cipher || !proactiveFeatureEnabled(row.binding)) return;
  const to = openRecipient(config, row.binding, row.sealed_recipient, row.subject_digest);
  if (!to || !profilesAllowed(row.binding, to)) return;
  const current = await loadFamily(client, config, row.binding, to, { family, actor: target.actor, scopes: row.grants });
  const find = (graph: FamilyGraph, endpoint: typeof target) => {
    const matches = graph.members.filter(m => m.linked_user_id === endpoint.actor);
    return matches.length === 1 && matches[0].id === endpoint.member ? matches[0] : undefined;
  };
  if (!current || !find(current.graph, target)) return;
  const sender = find(current.graph, author);
  const now = new Date();
  if (!sender || isWithinQuietHours(now, row.timezone, row.quiet_start, row.quiet_end)) return;
  const name = sender.name.slice(0, 70);
  const message: Reply = r.answer
    ? { private: true, text: name + (r.answer === "accepted" ? " hat zugesagt." : " kann leider nicht.") + "\n„" + r.text + "“" }
    : { private: true, text: name + " fragt dich\n„" + r.text + "“\nKannst du das übernehmen?",
        buttons: requestButtons(config, row.binding, r) };
  if (isSessionWindowOpen(row.last_inbound_at, now)) {
    const result = await deliverWhatsAppMessage(config, to, message);
    if (result.ok || result.uncertain || !result.outsideWindow) return;
  }
  // The approved template only invites the recipient to open their requests.
  const template = process.env.WHATSAPP_TEMPLATE_FAMILY_REQUEST?.trim();
  if (template) await deliverWhatsAppMessage(config, to, {
    private: true, text: "", template: { name: template, language: proactiveTemplates().language, params: [] },
  });
}
