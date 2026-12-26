import "server-only";
import { z } from "zod";
import { berlinDay } from "@/lib/berlin-date";
import { mentionsName, resolveFamilyAssignee } from "@/lib/agent/family-names";
import { label, shift } from "@/lib/week/model";
import type { createClient } from "@/lib/supabase/admin";
import { readAbsence } from "./context";
import { digest, equals, type Config } from "./config";
import { loadFamily, profilesAllowed } from "./family";
import type { Inbound, Reply } from "./messages";

type Client = ReturnType<typeof createClient>;
type Job = { id: number; lease: string; event_key: string; binding: string; received_at: string };
type Auth = { actor: string; family: string; scopes: string[] };
const subject = "Abmeldung für die Kita";
const reply = (text: string): Reply => ({ private: true, personalLookup: true, text });
const stale = reply("Diese Vorschau ist nicht mehr gültig. Bitte frag noch einmal.");
const token = (config: Config, source: string, send: boolean) =>
  "daycare:" + digest(config, "daycare", JSON.stringify([source, send]));

async function recipient(client: Client, family: string) {
  // A role is structured address-book data. Do not infer a destination from chat or OCR.
  const result = await client.from("contacts").select("id,email")
    .eq("family_id", family).eq("status", "confirmed").in("role", ["Kita", "Kindergarten", "Kindertagesstätte"])
    .limit(2);
  if (result.error || result.data?.length !== 1) return;
  return z.object({ id: z.uuid(), email: z.email() }).safeParse(result.data[0]).data;
}

function allowed(job: Job, auth: Auth, msg: Inbound) {
  return profilesAllowed(job.binding, msg.to) && auth.scopes.includes("tasks.read") &&
    auth.scopes.includes("tasks.propose") && !msg.forwarded && !msg.part && !msg.afterFile && !msg.run;
}

export async function daycarePreview(client: Client, config: Config, job: Job, auth: Auth, msg: Inbound,
  input: { child: string; day: string | null }): Promise<Reply> {
  if (!allowed(job, auth, msg) || !msg.messageId || msg.context || msg.command !== "text" ||
      !mentionsName(msg.text, input.child)) return stale;
  const today = berlinDay(new Date(job.received_at));
  const day = input.day ?? today;
  if (day < berlinDay(new Date()) || day > shift(today, 30))
    return reply("Für welchen Tag in den nächsten 30 Tagen soll ich die Abmeldung vorbereiten?");
  const { data, error } = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
  if (error || !data) return stale;
  const family = await loadFamily(client, config, job.binding, msg.to, auth);
  const match = resolveFamilyAssignee(input.child, family?.graph.members ?? []);
  if (!family || match.status !== "matched" || match.member.linked_user_id ||
      !label.safeParse(match.member.name).success || match.member.name.length > 70)
    return reply("Welches Kind meinst du? Nenn mir bitte den Namen aus eurem Familienprofil.");
  const child = match.member.name;
  const body = "Guten Tag,\n\n" + child + " kommt am " + day.split("-").reverse().join(".") +
    " nicht in die Kita.\n\nVielen Dank und freundliche Grüße\nDie Familie von " + child;
  const expires = new Date(Date.now() + 10 * 60000).toISOString();
  const guard = { expires, conversational: true, memoryRevision: data.revision ?? undefined, familyRevision: family.revision };
  const dest = await recipient(client, auth.family);
  if (!dest || !process.env.RESEND_API_KEY || !process.env.DIGEST_FROM_EMAIL)
    return { ...guard, ...reply("Zum Kopieren\n\n" + body + "\n\nNichts gesendet. " + (!dest
      ? "Bitte bestätige genau einen Kontakt mit der Rolle „Kita“ und E-Mail-Adresse in Ordilo."
      : "Der Mailversand ist noch nicht eingerichtet.")) };
  return {
    ...reply("Noch nicht gesendet. Soll ich diese E-Mail abschicken?\n\nAn " + dest.email + "\n" + subject + "\n\n" + body),
    ...guard,
    buttons: [{ id: token(config, job.event_key, true), title: "E-Mail senden" },
      { id: token(config, job.event_key, false), title: "Verwerfen" }],
    refs: { visible: [], more: false, filter: { match: null, from: null, through: null },
      absence: { member: match.member.id, child, day, contact: dest.id, email: dest.email, expires, body } },
  };
}

export async function decideDaycare(client: Client, config: Config, job: Job, auth: Auth, msg: Inbound): Promise<Reply> {
  if (!allowed(job, auth, msg) || msg.command !== "button" || !msg.context || !msg.button) return stale;
  const lease = { job: job.id, claim: job.lease };
  const [quoted, latest] = await Promise.all([
    client.rpc("wa_agent_context", { ...lease, reply_to: digest(config, "sent", msg.context) }),
    client.rpc("wa_agent_context", lease),
  ]);
  if (quoted.error || latest.error || !quoted.data || quoted.data.source !== latest.data?.source) return stale;
  const source = quoted.data.source;
  const draft = readAbsence(config, job.binding, auth, quoted.data);
  if (!draft || Date.parse(draft.expires) <= Date.now() || draft.day < berlinDay(new Date())) return stale;
  if (equals(msg.button, token(config, source, false))) return reply("Entwurf verworfen.");
  if (!equals(msg.button, token(config, source, true))) return stale;
  const dest = await recipient(client, auth.family);
  const family = await loadFamily(client, config, job.binding, msg.to, auth);
  if (dest?.id !== draft.contact || dest.email !== draft.email ||
      !family?.graph.members.some(m => m.id === draft.member && !m.linked_user_id && m.name === draft.child)) return stale;
  const from = process.env.DIGEST_FROM_EMAIL;
  const key = process.env.RESEND_API_KEY;
  if (!key || !from) return reply("Der Mailversand ist gerade nicht eingerichtet.");
  const consent = await client.rpc("wa_memory_read", lease);
  if (consent.error || !consent.data) return stale;
  const result = await fetch("https://api.resend.com/emails", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json",
      "Idempotency-Key": digest(config, "daycare-delivery", source) },
    body: JSON.stringify({ from, to: draft.email, subject, text: draft.body }),
  }).catch(() => null);
  if (result?.ok) return reply("Der Maildienst hat die Abmeldung angenommen.");
  return reply("Der Maildienst hat den Versand nicht bestätigt. Bitte prüfe bei der Kita, ob die Abmeldung angekommen ist.");
}
