import "server-only";
import { reminderTime } from "@/lib/agent/quick";
import { briefingDay } from "@/lib/agent/briefing";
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

function preview(config: Config, job: Job, to: string, when: Date, text: string) {
  return {
    private: true, to, deferred: true, reminder: true, text,
    expires: new Date(Math.min(Date.parse(job.received_at) + 900000, when.getTime())).toISOString(),
    buttons: [{ id: sign(config, "confirm", job.event_key), title: "Ja, erinner mich" },
      { id: sign(config, "cancel", job.event_key), title: "Abbrechen" }],
  };
}

export function scheduledBriefing(text: string, received: string) {
  const match = /^(?:schick(?:e)? mir (?:bitte )?(?:das |mein )?)?(morgenbriefing|abendbriefing) (?:in (\d{1,3}) (minuten|stunden)|(?:(heute|morgen) )?um ([01]?\d|2[0-3])(?::([0-5]\d)(?: uhr)?| uhr))[.!]?$/iu.exec(text.trim());
  if (!match) return;
  const at = reminderTime(Date.parse(received),match[2],match[3],match[4],match[5],match[6]);
  if (!at) return null;
  const day = briefingDay(match[1], at);
  if (!day) return null;
  return { at, text: match[1], briefing: day };
}

export async function offerReminder(client: Client, config: Config, job: Job, to: string,
  reminder: { at: string; text: string; briefing?: string }): Promise<Reply | null> {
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
  const proposal = preview(config, job, to, when,
    reminder.briefing ? "Soll ich dir am "+label(when)+" Uhr einmalig deine offenen Aufgaben und Routinen für den "+
      reminder.briefing.split("-").reverse().join(".")+" hier schicken?" :
    "Soll ich dich am " + label(when) + " Uhr hier an „" + reminder.text + "“ erinnern?");
  const { data, error } = await client.rpc("wa_remind", {
    job: job.id, claim: job.lease, operation: "prepare", due_at: when.toISOString(), next_event: next,
    content: seal(config, "outbox:" + job.event_key, proposal),
    body: seal(config, "outbox:" + next, { private: true, to, reminder: true, deferred: true,
      briefing: reminder.briefing, expires: when.toISOString(), text: reminder.briefing ? "" : "Gleich um " + new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(when) + " Uhr\n" + reminder.text }),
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

export async function offerSeries(client: Client, config: Config, job: Job, msg: Inbound,
  ordinary: (request: string) => Promise<boolean>): Promise<Reply | null | undefined> {
  const match = /^erinnere? mich (\d{1,2})[ -]?mal alle (\d{1,3}) (minuten|stunden) an (.{1,160})$/iu.exec(msg.text);
  if (!match) return;
  const count = Number(match[1]);
  const step = Number(match[2]) * (/stunden/i.test(match[3]) ? 60 : 1);
  if (count < 2 || count > 6 || step < 10 || count * step > 23 * 60) {
    return { private: true, text: "Ich kann dich hier zwei bis sechs Mal innerhalb von 23 Stunden erinnern, mit mindestens zehn Minuten Abstand." };
  }
  const start = Date.parse(job.received_at);
  if (!await ordinary("Erinnere mich in "+step+" Minuten an "+match[4]).catch(() => false)) {
    return { private: true, text: "Ich kann nur einfache Alltagserinnerungen übernehmen." };
  }
  const times = Array.from({ length: count }, (_,i) => new Date(start + (i+1)*step*60000));
  const items = times.map((when,i) => {
    const key = digest(config,"reminder",job.event_key+":"+i);
    const due = when.toISOString();
    const body = seal(config,"outbox:"+key,{ private: true, to: msg.to, reminder: true, deferred: true,
      expires: due, text: "Erinnerung "+(i+1)+" von "+count+" · "+label(when)+" Uhr\n"+match[4] });
    return { key, due, body };
  });
  const proposal = preview(config, job, msg.to, times[0],
    "Soll ich dich "+count+" Mal an „"+match[4]+"“ erinnern?\n"+times.map(t => label(t)+" Uhr").join("\n"));
  const { data,error } = await client.rpc("wa_series",{
    job: job.id,claim: job.lease,content: seal(config,"outbox:"+job.event_key,proposal),items,
  });
  if (error) throw Error("Series checkpoint failed");
  return data ? null : stale;
}
