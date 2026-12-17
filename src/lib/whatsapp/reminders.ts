import "server-only";
import type { createClient } from "@/lib/supabase/admin";
import { digest, equals, seal, type Config } from "./config";
import type { Inbound, Reply } from "./messages";

type Client = ReturnType<typeof createClient>;
type Job = { id: number; lease: string; received_at: string; event_key: string };
const stale = { private: true, text: "Der Vorschlag ist abgelaufen oder die Zeit ist zu knapp. Nenn mir bitte eine neue Uhrzeit." };
const label = (when: Date) => new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin", weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit",
}).format(when);

function sign(config: Config, action: string, event: string) {
  const name = "remind:" + action + ":" + event;
  return name + ":" + digest(config, "button", name);
}

export async function offerReminder(client: Client, config: Config, job: Job, to: string,
  reminder: { at: string; text: string }): Promise<Reply | null> {
  const when = new Date(reminder.at);
  const start = Date.parse(job.received_at);
  if (!Number.isFinite(when.getTime()) || when.getTime() <= Date.now() ||
      when.getTime() > start + 23 * 3600000) {
    return { private: true, text: "Ich kann dich hier nur innerhalb der nächsten 23 Stunden erinnern. Welche Uhrzeit passt?" };
  }
  if (when.getTime() <= Date.now() + 30000) {
    return { private: true, text: "Das ist zu knapp. Nenn mir bitte eine Uhrzeit mit etwas mehr Vorlauf." };
  }
  const next = digest(config, "reminder", job.event_key);
  const proposal = {
    private: true, to, deferred: true, reminder: true,
    expires: new Date(Math.min(start + 900000, when.getTime())).toISOString(),
    text: "Soll ich dich am " + label(when) + " Uhr hier an „" + reminder.text + "“ erinnern?",
    buttons: [{ id: sign(config, "confirm", job.event_key), title: "Ja, erinner mich" },
      { id: sign(config, "cancel", job.event_key), title: "Abbrechen" }],
  };
  const { data, error } = await client.rpc("wa_remind", {
    job: job.id, claim: job.lease, operation: "prepare", due_at: when.toISOString(), next_event: next,
    content: seal(config, "outbox:" + job.event_key, proposal),
    body: seal(config, "outbox:" + next, { private: true, to, reminder: true, deferred: true,
      expires: when.toISOString(), text: "Gleich um " + new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(when) + " Uhr\n" + reminder.text }),
  });
  if (error) throw Error("Reminder checkpoint failed");
  return data ? null : stale;
}

export async function decideReminder(client: Client, config: Config, job: Job, msg: Inbound) {
  const match = /^remind:(confirm|cancel):([a-f0-9]{64}):[a-f0-9]{64}$/.exec(msg.button ?? "");
  if (!match || !msg.context || !equals(msg.button!, sign(config, match[1], match[2]))) return stale;
  const text = match[1] === "confirm" ? "Alles klar, ich erinnere dich hier." : "Okay, ich lasse die Erinnerung weg.";
  const { data, error } = await client.rpc("wa_remind", {
    job: job.id, claim: job.lease, operation: match[1], original: match[2],
    reply_to: digest(config, "sent", msg.context),
    content: seal(config, "outbox:" + job.event_key, { private: true, to: msg.to, text, deferred: true, reminder: match[1] === "confirm" }),
  });
  if (error) throw Error("Reminder decision failed");
  return data ? null : stale;
}
