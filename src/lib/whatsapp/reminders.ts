import "server-only";
import { cardCopy, fillCopy } from "@/lib/agent/card-copy";
import { watchWindow, watchTime } from "@/lib/agent/watch";
import { conversationalPilot, proactiveFeatureEnabled } from "@/lib/agent/capabilities";
import { reminderTime } from "@/lib/agent/date-math";
import { briefingDay } from "@/lib/agent/briefing";
import type { createClient } from "@/lib/supabase/admin";
import { digest, equals, seal, type Config } from "./config";
import type { Inbound, Reply } from "./messages";

type Client = ReturnType<typeof createClient>;
type Job = { id: number; lease: string; received_at: string; event_key: string };
const stale = { private: true, text: "Der Vorschlag ist abgelaufen oder die Zeit ist zu knapp. Nenn mir bitte eine neue Uhrzeit." };
type Copy = Awaited<ReturnType<typeof cardCopy<"reminder">>>;
const label = (when: Date, locale = "de") => new Intl.DateTimeFormat(locale, {
  timeZone: "Europe/Berlin", weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit",
}).format(when);

// Only timestamps leave the database. Neither the payload nor timing is sent to the model.
export async function pendingReminders(client: Client, binding: string, received: string, language?: string, actor?: string): Promise<Reply> {
  const { labels, locale } = await cardCopy("reminder", language, actor);
  const { data, error } = await client.from("wa_reminders").select("send_at,ack:wa_jobs!wa_reminders_confirmed_by_fkey!inner()")
    .eq("binding", binding).eq("is_watch", false)
    .eq("ack.binding", binding).eq("ack.phase", "sent").not("ack.sent_digest", "is", null)
    .gt("send_at", received)
    .order("send_at", { ascending: true }).limit(9);
  const text = error || !data ? labels.failed
    : !data.length ? labels.empty
    : [labels.pending, ...data.slice(0, 8).map(row => label(new Date(row.send_at), locale)),
      ...(data.length > 8 ? [labels.more] : [])].join("\n");
  return { private: true, conversational: true, text };
}

function sign(config: Config, action: string, event: string, watch=false, language?: string) {
  const name = (watch?"watch:":"remind:") + action + ":" + event + (language ? ":" + language : "");
  return name + ":" + digest(config, "button", name);
}

function preview(config: Config, job: Job, to: string, when: Date, text: string, watch=false, copy?: Copy) {
  const locale = copy?.locale === "de" ? undefined : copy?.locale;
  return {
    private: true, to, deferred: true, reminder: true, text, watch:watch||undefined,
    expires: new Date(Math.min(Date.parse(job.received_at) + 900000, when.getTime())).toISOString(),
    buttons: [{ id: sign(config, "confirm", job.event_key, watch, locale), title: watch ? "Ja, prüf das" : copy?.labels.confirm ?? "Ja, erinner mich" },
      { id: sign(config, "cancel", job.event_key, watch, locale), title: copy?.labels.cancel ?? "Abbrechen" }],
  };
}

export function scheduledBriefing(text: string, received: string, watch=false) {
  const match = /^(?:schick(?:e)? mir (?:bitte )?(?:das |mein )?)?(morgenbriefing|abendbriefing) (?:in (\d{1,3}) (minuten|stunden)|(?:(heute|morgen) )?um ([01]?\d|2[0-3])(?::([0-5]\d)(?: uhr)?| uhr))[.!]?$/iu.exec(text.trim());
  if (!match) return;
  const at = watch && match[5] ? watchTime(received,match[4],match[5],match[6]) : reminderTime(Date.parse(received),match[2],match[3],match[4],match[5],match[6]);
  if (!at) return null;
  const day = briefingDay(match[1].toLowerCase() === "abendbriefing" ? "tomorrow" : "today", at);
  if (!day) return null;
  return { at, text: match[1], briefing: day };
}

export function watchesEnabled(binding:string,to:string) {
  return !!binding && proactiveFeatureEnabled(binding) && conversationalPilot(binding,to);
}

const unavailable={private:true,text:"Der Tagescheck ist hier gerade nicht verfügbar."};
const expired={private:true,text:"Das hat nicht geklappt. Pro Tag ist nur ein bestätigter Check möglich. Die Taste gilt 15 Minuten."};
export async function watchRequest(client:Client,config:Config,job:Job & {binding:string},msg:Inbound,canRead:boolean) {
  const request=msg.text.trim();
  if (msg.command!=="text" || !/^tagescheck\b/iu.test(request)) return;
  if (msg.forwarded || msg.context || msg.run || msg.part || msg.afterFile || !msg.messageId)
    return {private:true,text:"Schreib mir den Tagescheck bitte direkt hier."};
  if (/^tagescheck aus[.!]?$/iu.test(request)) {
    const content=seal(config,"outbox:"+job.event_key,{private:true,to:msg.to,
      text:"Ich habe die offenen Tageschecks gestoppt. Deine Erinnerungen bleiben bestehen."});
    const result=await client.rpc("wa_watch",{job:job.id,claim:job.lease,operation:"off",content});
    return result.error || !result.data ? {private:true,text:"Ich konnte die Checks nicht stoppen. Bitte versuch es noch mal."} : null;
  }
  if (!canRead || !watchesEnabled(job.binding,msg.to)) return unavailable;
  const schedule=scheduledBriefing(request.replace(/^tagescheck/iu,"Morgenbriefing"),job.received_at,true);
  if (!schedule || !watchWindow(new Date(schedule.at))) return {private:true,
    text:"Wann soll ich nach Überschneidungen schauen? Das geht von 08:01 bis 20 Uhr in den nächsten 23 Stunden. Schreib zum Beispiel „Tagescheck morgen um 9 Uhr“."};
  return offerReminder(client,config,job,msg.to,{...schedule,watch:true});
}

export async function offerReminder(client: Client, config: Config, job: Job, to: string,
  reminder: { at: string; text: string; briefing?: string; watch?:boolean }, copy?: Copy): Promise<Reply | null> {
  const ui = copy ?? await cardCopy("reminder", undefined);
  const { labels, locale } = ui;
  const when = new Date(reminder.at);
  const start = Date.parse(job.received_at);
  if (!Number.isFinite(when.getTime()) || when.getTime() <= Date.now() ||
      when.getTime() > start + 23 * 3600000) {
    return { private: true, text: fillCopy(labels.range, { hours: "23" }) };
  }
  if (when.getTime() <= Date.now() + 30000) {
    return { private: true, text: labels.soon };
  }
  const next = digest(config, "reminder", job.event_key);
  const proposal = preview(config, job, to, when,
    reminder.watch ? "Soll ich am "+label(when)+" Uhr einmal nachsehen, ob offene Aufgaben und Routinen für später am Tag zur gleichen Zeit anstehen? Nur dann schreibe ich dir hier. Mit „Tagescheck aus“ stoppst du den Check." :
    reminder.briefing ? "Soll ich dir am "+label(when)+" Uhr einmalig deine offenen Aufgaben und Routinen für den "+
      reminder.briefing.split("-").reverse().join(".")+" hier schicken?" :
    fillCopy(labels.ask, { when: label(when, locale), subject: reminder.text }), reminder.watch, ui);
  const time = new Intl.DateTimeFormat(locale, {
    timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit",
  }).format(when);
  const { data, error } = await client.rpc(reminder.watch?"wa_watch":"wa_remind", {
    job: job.id, claim: job.lease, operation: "prepare", due_at: when.toISOString(), next_event: next,
    content: seal(config, "outbox:" + job.event_key, proposal),
    body: seal(config, "outbox:" + next, { private: true, to, reminder: true, deferred: true,
      watch:reminder.watch, briefing: reminder.briefing, expires: when.toISOString(), text: reminder.briefing ? "" : fillCopy(labels.due, { time }) + "\n" + reminder.text }),
  });
  if (error) throw Error("Reminder checkpoint failed");
  return data ? null : reminder.watch ? expired : { private: true, text: labels.stale };
}

export async function decideReminder(client: Client, config: Config, job: Job & {binding?:string|null}, msg: Inbound) {
  const watch=msg.button?.startsWith("watch:")??false;
  if (watch && (msg.forwarded || !job.binding || !watchesEnabled(job.binding,msg.to))) return unavailable;
  const match = /^(?:remind|watch):(confirm|cancel):([a-f0-9]{64})(?::([A-Za-z0-9-]{2,30}))?:[a-f0-9]{64}$/.exec(msg.button ?? "");
  if (!match || !msg.context || !equals(msg.button!, sign(config, match[1], match[2], watch, match[3]))) return stale;
  // Only reuse previously checked copy on a tap. Never send a receipt to a model.
  const { labels } = await cardCopy("reminder", match[3]);
  const text = watch ? (match[1]==="confirm"?"Mach ich. Ich melde mich nur, wenn sich etwas überschneidet. Mit „Tagescheck aus“ kannst du das stoppen.":"Alles klar, ich lasse den Check weg.") : match[1] === "confirm" ? labels.saved : labels.cancelled;
  const { data, error } = await client.rpc(watch?"wa_watch":"wa_remind", {
    job: job.id, claim: job.lease, operation: match[1], original: match[2],
    reply_to: digest(config, "sent", msg.context),
    content: seal(config, "outbox:" + job.event_key, { private: true, to: msg.to, text, deferred: true, reminder: match[1] === "confirm" }),
  });
  if (error) throw Error("Reminder decision failed");
  return data ? null : watch ? expired : { private: true, text: labels.stale };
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
