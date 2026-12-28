import "server-only";
import { z } from "zod";
import { berlinDay } from "@/lib/berlin-date";
import { mentionsName, resolveFamilyAssignee } from "@/lib/agent/family-names";
import { relatives } from "@/lib/agent/family-graph";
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
const token = (config: Config, source: string, action: "attend" | "send" | "discard") =>
  "daycare:" + digest(config, "daycare", JSON.stringify([source, action]));

async function recipient(client: Client, family: string) {
  const result = await client.from("contacts").select("id,name,email")
    .eq("family_id", family).eq("status", "confirmed").in("role", ["Kita", "Kindergarten", "Kindertagesstätte"])
    .limit(2);
  if (result.error || result.data?.length !== 1) return;
  return z.object({ id: z.uuid(), name: label, email: z.email() }).safeParse(result.data[0]).data;
}

function allowed(job: Job, auth: Auth, msg: Inbound) {
  return profilesAllowed(job.binding, msg.to) && auth.scopes.includes("tasks.read") &&
    auth.scopes.includes("tasks.propose") && !msg.forwarded && !msg.part && !msg.afterFile && !msg.run;
}

// The speaker must be a linked parent. A contact, age or surname alone cannot
// establish either parenthood or attendance at a particular facility.
async function participants(client: Client, config: Config, job: Job, auth: Auth, msg: Inbound, name: string) {
  const family = await loadFamily(client, config, job.binding, msg.to, auth);
  if (!family) return;
  const match = resolveFamilyAssignee(name, family.graph.members);
  const parent = family.graph.members.find(m => m.linked_user_id === auth.actor);
  if (!parent || !label.safeParse(parent.name).success || match.status !== "matched" ||
      match.member.linked_user_id || !label.safeParse(match.member.name).success || match.member.name.length > 70 ||
      !relatives(family.graph, "kinder").some(m => m.id === match.member.id)) return;
  const dest = await recipient(client, auth.family);
  if (!dest) return { error: "Bitte bestätige genau einen Kontakt mit der Rolle „Kita“ und E-Mail-Adresse in Ordilo." };
  const user = await client.auth.admin.getUserById(auth.actor);
  const account = user.data.user;
  const address = z.email().safeParse(account?.email);
  if (user.error || account?.id !== auth.actor || !account.email_confirmed_at || !address.success)
    return { error: "Bitte bestätige zuerst deine eigene E-Mail-Adresse in Ordilo." };
  return { family, child: match.member.name, member: match.member.id, parent: parent.name, sender: parent.id,
    replyTo: address.data, contact: dest.id, facility: dest.name, email: dest.email };
}

const empty = { visible: [], more: false, filter: { match: null, from: null, through: null } };
const buttons = (config: Config, source: string, attend: boolean) => [
  { id: token(config, source, attend ? "attend" : "send"), title: attend ? "Ja, stimmt" : "E-Mail senden" },
  { id: token(config, source, "discard"), title: attend ? "Nein" : "Verwerfen" },
];

export async function daycarePreview(client: Client, config: Config, job: Job, auth: Auth, msg: Inbound,
  input: { child: string; day: string | null }, transcribed = false): Promise<Reply> {
  if (!allowed(job, auth, msg) || (!msg.messageId && !transcribed) || msg.context || msg.command !== "text" ||
      !mentionsName(msg.text, input.child)) return stale;
  const today = berlinDay(new Date(job.received_at));
  const day = input.day ?? today;
  if (day < berlinDay(new Date()) || day > shift(today, 30))
    return reply("Für welchen Tag in den nächsten 30 Tagen soll ich die Abmeldung vorbereiten?");
  const { data, error } = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
  if (error || !data) return stale;
  const people = await participants(client, config, job, auth, msg, input.child);
  if (!people) return reply("Ich kann nur ein eindeutig zugeordnetes eigenes Kind abmelden. Bitte prüfe eure Beziehungen im Familienprofil.");
  if ("error" in people) return reply(people.error!);
  const { family, ...details } = people;
  const expires = new Date(Date.now() + 10 * 60000).toISOString();
  const question = "Geht " + details.child + " in diese Kita („" + details.facility + "“, " + details.email +
    ")? Soll ich die Abmeldung für den " + day.split("-").reverse().join(".") + " vorbereiten? Es wird noch nichts gesendet.";
  return {
    ...reply(question), expires, conversational: true, memoryRevision: data.revision ?? undefined, familyRevision: family.revision,
    buttons: buttons(config, job.event_key, true),
    refs: { ...empty, absence: { ...details, day, expires, stage: "attendance" } },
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
  if (equals(msg.button, token(config, source, "discard"))) return reply("Verworfen. Ich habe nichts gesendet.");
  const attend = draft.stage === "attendance";
  if (!equals(msg.button, token(config, source, attend ? "attend" : "send"))) return stale;
  const people = await participants(client, config, job, auth, msg, draft.child);
  if (!people || "error" in people) return stale;
  const { family, ...details } = people;
  for (const field of ["member","child","contact","facility","email","sender","parent","replyTo"] as const) {
    if (details[field] !== draft[field]) return stale;
  }
  const consent = await client.rpc("wa_memory_read", lease);
  if (consent.error || !consent.data || Date.parse(draft.expires) <= Date.now()) return stale;
  const from = process.env.DIGEST_FROM_EMAIL;
  const key = process.env.RESEND_API_KEY;
  if (attend) {
    const body = "Guten Tag,\n\n" + draft.child + " kommt am " + draft.day.split("-").reverse().join(".") +
      " nicht in die Kita.\n\nVielen Dank und freundliche Grüße\n" + draft.parent;
    const guard = { expires: draft.expires, conversational: true, memoryRevision: consent.data.revision ?? undefined,
      familyRevision: family.revision };
    if (!key || !from) return { ...guard, ...reply("Zum Kopieren\n\n" + body + "\n\nNichts gesendet. Der Mailversand ist noch nicht eingerichtet.") };
    return {
      ...guard, ...reply("Noch nicht gesendet. Soll ich diese E-Mail abschicken?\n\nAn " + draft.email +
        "\nAntworten an " + draft.replyTo + "\n" + subject + "\n\n" + body),
      buttons: buttons(config, job.event_key, false),
      refs: { ...empty, absence: { ...draft, stage: "send", body } },
    };
  }
  if (!draft.body || !key || !from) return stale;
  const result = await fetch("https://api.resend.com/emails", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json",
      "Idempotency-Key": digest(config, "daycare-delivery", source) },
    body: JSON.stringify({ from, to: draft.email, reply_to: draft.replyTo, subject, text: draft.body }),
  }).catch(() => null);
  if (result?.ok) return reply("Der Maildienst hat die Abmeldung angenommen.");
  return reply("Der Maildienst hat den Versand nicht bestätigt. Bitte prüfe bei der Kita, ob die Abmeldung angekommen ist.");
}
