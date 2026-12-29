import "server-only";
import { z } from "zod";
import { calendarFollowUp, type CalendarChange } from "./calendar-followup";
import { calendarPrefix } from "./permissions";
import { checkSlot } from "@/lib/agent/availability";
import { berlinDay } from "@/lib/berlin-date";
import type { createClient } from "@/lib/supabase/admin";
import { digest, open, seal, type Config } from "./config";
import type { Inbound, Reply } from "./messages";

const repeats = ["none","weekly","biweekly","monthly","yearly"] as const;
const rhythms: Record<typeof repeats[number], string> = { none: "", weekly: "wöchentlich", biweekly: "alle zwei Wochen", monthly: "monatlich", yearly: "jährlich" };
const event = z.object({
  title: z.string().trim().min(1).max(160), day: z.iso.date(),
  start: z.iso.time({ precision: -1 }), end: z.iso.time({ precision: -1 }),
});
const existing = event.extend({ id: z.uuid(), responsibleMemberId: z.uuid().nullable().optional() });
const draft = event.extend({
  action: z.enum(["create", "move", "delete"]), repeat: z.enum(repeats),
  id: z.uuid().optional(), oldDay: z.iso.date().optional(), oldStart: z.string().optional(), oldEnd: z.string().optional(),
  responsibleMemberId: z.uuid().optional(), responsibleName: z.string().trim().optional(),
});
type Job = { attempts?: number; id: number; lease: string; event_key: string; received_at: string };

export type CalendarProposalInput = {
  action: "create" | "move" | "delete";
  title: string;
  day: string;
  start?: string | null;
  end?: string | null;
  newDay?: string | null;
  repeat?: (typeof repeats)[number] | null;
  responsibleMemberId?: string | null;
  responsibleName?: string | null;
};

export function parseGermanCalendarDate(value: string, now: string): string {
  const lower = value.trim().toLowerCase();
  const today = berlinDay(new Date(now));
  if (lower === "heute") return today;
  if (lower === "morgen") return new Date(Date.parse(today + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);
  if (lower === "übermorgen") return new Date(Date.parse(today + "T00:00:00Z") + 2 * 86400000).toISOString().slice(0, 10);
  const full = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(lower);
  if (full) {
    return `${full[3]}-${full[2].padStart(2, "0")}-${full[1].padStart(2, "0")}`;
  }
  const short = /^(\d{1,2})\.(\d{1,2})\.?$/.exec(lower);
  if (short) {
    const year = Number(today.slice(0, 4));
    const md = `${short[2].padStart(2, "0")}-${short[1].padStart(2, "0")}`;
    // Advance up to 4 years to handle both already-passed dates and Feb 29 leap years.
    for (let offset = 0; offset <= 4; offset++) {
      const candidate = `${year + offset}-${md}`;
      if (z.iso.date().safeParse(candidate).success && candidate >= today) return candidate;
    }
    return "";
  }
  return "";
}

const clock = (s: string) => (s.includes(":") ? s : s + ":00").padStart(5,"0");
const minutes = (time: string) => Number(time.slice(0,2))*60 + Number(time.slice(3));
function shiftedEnd(start: string, previous?: { start: string; end: string }) {
  const duration = previous ? minutes(previous.end) - minutes(previous.start) : 60;
  const end = minutes(start) + duration;
  return clock(Math.floor(end/60)+":"+String(end%60).padStart(2,"0"));
}
const label = (day: string) => day.split("-").reverse().join(".");
const results: Record<string,string> = {
  created: "Steht im Familienkalender.", moved: "Hab den Termin verschoben.", deleted: "Hab den Termin gelöscht.",
  cancelled: "Alles klar, ich lasse den Kalender so.", exists: "Der Termin steht schon im Kalender.",
};
const stale = "Der Vorschlag ist nicht mehr gültig. Schick mir den Termin bitte noch mal.";
const helpText = "Wie soll der Termin aussehen? Zum Beispiel „Termin Zahnarzt morgen um 15 Uhr“ oder „Verschiebe Termin Zahnarzt morgen auf 22.12.2026 um 16 Uhr“.";

function calendarReply(text: string): Reply {
  return { private: true, calendarRead: true, calendarWrite: true, text };
}

async function calendarRpc(
  client: ReturnType<typeof createClient>,
  job: Job,
  operation: string,
  args: { source_key?: string; reply_to?: string; cipher?: string; command?: Record<string, string> },
) {
  const { data, error } = await client.rpc("wa_calendar", { job: job.id, claim: job.lease, operation, ...args });
  if (error) throw Error("Calendar unavailable");
  return data;
}

export async function proposeCalendarAction(
  client: ReturnType<typeof createClient>,
  config: Config,
  job: Job,
  family: string,
  input: CalendarProposalInput,
): Promise<Reply> {
  const { action, title, day } = input;
  const from = input.start ?? undefined;
  const to = input.end ?? undefined;
  const next = input.newDay ?? undefined;
  const repeat = input.repeat ?? "none";

  if (!z.iso.date().safeParse(day).success || (action === "delete" ? from || next : !from) ||
      (action !== "move" && next) || (action !== "create" && repeat !== "none")) {
    return calendarReply(helpText);
  }
  let previous;
  if (action !== "create") {
    const rows = await calendarRpc(client, job, "lookup", { command: { day, title } });
    if (!rows) return calendarReply(stale);
    const found = existing.array().safeParse(JSON.parse(rows));
    if (!found.success || found.data.length !== 1) return calendarReply("Ich finde keinen eindeutigen Einzeltermin, den du hier angelegt hast.");
    previous = found.data[0];
  }
  const start = from ? clock(from) : previous!.start;
  const end = to ? clock(to) : shiftedEnd(start, previous);
  const responsibleMemberId = action === "create"
    ? (input.responsibleMemberId ?? undefined)
    : (previous?.responsibleMemberId ?? undefined);
  const parsed = draft.safeParse({
    action,
    title: previous?.title ?? title,
    day: next ?? day,
    start,
    end,
    repeat,
    ...(responsibleMemberId ? { responsibleMemberId } : {}),
    ...(action === "create" && input.responsibleName ? { responsibleName: input.responsibleName } : {}),
    ...(previous && { id: previous.id, oldDay: day, oldStart: previous.start, oldEnd: previous.end }),
  });
  if (!parsed.success || end <= start) return calendarReply(helpText);
  return previewCalendar(client, config, job, family, parsed.data);
}

type Draft = z.infer<typeof draft>;
type Reference = { source_key: string; reply_to?: string };
type Pending = { ref: Reference; command: Draft };
type Revision = CalendarChange & {
  repeat?: (typeof repeats)[number] | null; assignee?: string | null;
  responsible?: { id: string; name: string };
};

async function previewCalendar(
  client: ReturnType<typeof createClient>, config: Config, job: Job, family: string,
  command: Draft, ref?: Reference | "resume",
): Promise<Reply> {
  const { action, day, start, end } = command;
  const when = label(day) + " von " + start + " bis " + end + " Uhr";
  const ownerNote = action === "create" && command.responsibleName ? " (zuständig: " + command.responsibleName + ")" : "";
  const change = action === "move"
    ? "vom " + label(command.oldDay!) + " (" + command.oldStart + "–" + command.oldEnd + " Uhr) auf den " + when + " verschieben"
    : "am " + when + (command.repeat !== "none" ? ", " + rhythms[command.repeat] : "") + ownerNote + (action === "delete" ? " löschen" : " eintragen");
  const warning = action === "delete" ? "" : await checkSlot(client, family, command);
  if (ref !== "resume") {
    const cipher = seal(config, "calendar:" + job.event_key, command);
    if (await calendarRpc(client, job, ref ? "revise" : "prepare", { ...ref, cipher }) !== "prepared") return calendarReply(stale);
  }
  const scope = command.repeat === "none" ? "" : "Ich prüfe nur den ersten Termin der Serie. ";
  const button = (op: string, btnTitle: string) => ({
    title: btnTitle,
    id: "cal:" + op + ":" + job.event_key + ":" + digest(config, "calendar", op + ":" + job.event_key),
  });
  return {
    ...calendarReply(scope + warning + "Soll ich „" + command.title + "“ " + change + "?"),
    refs: action === "delete" ? undefined : {
      calendarDraft: true, visible: [], more: false, filter: { match: null, from: null, through: null },
    },
    expires: new Date(Date.parse(job.received_at) + 900000).toISOString(),
    buttons: [
      button("apply", action === "delete" ? "Löschen" : action === "move" ? "Verschieben" : "Eintragen"),
      button("cancel", "Abbrechen"),
    ],
  };
}

// Keep IDs, the old event snapshot and the signed button reference server-side.
export async function pendingCalendar(
  client: ReturnType<typeof createClient>, config: Config, job: Job & { binding?: string }, msg: Inbound, source?: string, carried = false,
): Promise<Pending | undefined> {
  if (msg.command !== "text" || msg.part || msg.afterFile || msg.forwarded || msg.run) return;
  let reply_to = msg.context ? digest(config, "sent", msg.context) : undefined;
  // The latest reply was a pause, so point at the preview before it. The
  // follow-up below still checks chat, grants and age for that message.
  if (carried && !reply_to && job.binding) {
    const sent = await client.from("wa_jobs").select("event_key,sent_digest").eq("binding", job.binding)
      .eq("phase", "sent").not("calendar_cipher", "is", null).order("id", { ascending: false }).limit(1).maybeSingle();
    if (!sent.data?.sent_digest) return;
    source = sent.data.event_key;
    reply_to = sent.data.sent_digest;
  }
  const value = await calendarRpc(client, job, "followup", { source_key: source, reply_to });
  if (!value) return;
  const saved = z.object({ source: z.string(), cipher: z.string() }).parse(JSON.parse(value));
  const command = draft.parse(open(config, "calendar:" + saved.source, saved.cipher));
  if (command.action === "delete") return;
  return { ref: { source_key: saved.source, reply_to }, command };
}

export async function reviseCalendar(
  client: ReturnType<typeof createClient>, config: Config, job: Job, family: string,
  pending: Pending, patch: Revision,
): Promise<Reply> {
  const { command, ref } = pending;
  if (command.action === "delete" || (command.action === "move" && ((patch.title && patch.title !== command.title) ||
      (patch.repeat && patch.repeat !== command.repeat) || patch.assignee)))
    return calendarReply("Beim Verschieben kann ich nur Datum und Uhrzeit ändern.");
  const { responsible } = patch;
  if (patch.assignee && !responsible)
    return calendarReply("Wen genau meinst du? Bitte nenne den vollen Namen aus eurer Familie. Antworte dafür direkt auf den Vorschlag.");
  const next = draft.safeParse({
    ...command, title: patch.title ?? command.title, day: patch.day ?? command.day,
    start: patch.start ?? command.start,
    end: patch.end ?? (patch.start ? shiftedEnd(patch.start, command) : command.end),
    repeat: patch.repeat ?? command.repeat,
    ...(responsible && { responsibleMemberId: responsible.id, responsibleName: responsible.name }),
  });
  if (!next.success || next.data.end <= next.data.start)
    return calendarReply("Welche Uhrzeiten meinst du für „" + command.title + "“? Antworte bitte direkt auf den Vorschlag mit Start und Ende, zum Beispiel „von 11:30 bis 14:30 Uhr“.");
  return previewCalendar(client, config, job, family, next.data, ref);
}

// The exact preview an earlier attempt prepared. Never parses the message.
export async function resumeCalendar(
  client: ReturnType<typeof createClient>, config: Config, job: Job, family: string,
): Promise<Reply | undefined> {
  if ((job.attempts ?? 1) < 2) return;
  const saved = await calendarRpc(client, job, "resume", {});
  if (saved === "expired") return calendarReply(stale);
  if (!saved) return;
  const command = draft.parse(open(config, "calendar:" + job.event_key, saved));
  return previewCalendar(client, config, job, family, command, "resume");
}

export async function calendarAction(client: ReturnType<typeof createClient>, config: Config, job: Job, msg: Inbound, family: string): Promise<Reply | undefined> {
  if (msg.command === "button" && msg.button?.startsWith("cal:")) {
    const [,op,key,sig] = msg.button.split(":");
    if (!msg.context || !/^(apply|cancel)$/.test(op) || sig !== digest(config,"calendar",op+":"+key)) return calendarReply(stale);
    const ref = { source_key: key, reply_to: digest(config,"sent",msg.context) };
    const value = await calendarRpc(client, job, "read", ref);
    if (!value) return calendarReply(stale);
    if (Object.hasOwn(results,value)) return calendarReply(results[value]);
    const command = draft.parse(open(config,"calendar:"+key,value));
    const outcome = await calendarRpc(client, job, op, { ...ref, cipher: value, command });
    return calendarReply(results[outcome] ?? stale);
  }
  if (msg.command !== "text" || msg.part || msg.afterFile) return;
  // Recover the exact replacement before either the local parser or the
  // general dialog can apply the request a second time.
  const resumed = await resumeCalendar(client, config, job, family);
  if (resumed) return resumed;
  const prefix = calendarPrefix.exec(msg.text);
  if (!prefix) {
    const followUp = calendarFollowUp(msg.text, job.received_at);
    if (!followUp) return;
    const pending = await pendingCalendar(client, config, job, msg);
    if (!pending) return;
    const patch = followUp(pending.command);
    if (patch) return reviseCalendar(client, config, job, family, pending, patch);
    return;
  }
  const verb = prefix[1];
  const dateToken = "heute|morgen|übermorgen|\\d{1,2}\\.\\d{1,2}\\.\\d{4}|\\d{1,2}\\.\\d{1,2}\\.";
  const pattern = new RegExp(
    `^(.+?)\\s+(?:am )?(${dateToken})(?: auf (?:den )?(${dateToken}))?(?: (?:um|von) (\\d{1,2}(?::\\d\\d)?)(?: uhr)?(?: bis (\\d{1,2}(?::\\d\\d)?)(?: uhr)?)?)?(?: (wöchentlich|alle zwei wochen|monatlich|jährlich))?[.!]?$`,
    "iu",
  );
  const match = pattern.exec(msg.text.slice(prefix[0].length));
  if (!match) return;
  const [,title,first,next,from,to,frequency] = match;
  const action = verb?.toLowerCase() === "lösche" ? "delete" : verb ? "move" : "create";
  const day = parseGermanCalendarDate(first, job.received_at);
  const newDay = next ? parseGermanCalendarDate(next, job.received_at) : undefined;
  const repeat = (Object.entries(rhythms).find(([,name]) => name.toLowerCase() === frequency?.toLowerCase())?.[0] ?? "none") as (typeof repeats)[number];
  return proposeCalendarAction(client, config, job, family, {
    action,
    title,
    day,
    start: from ?? null,
    end: to ?? null,
    newDay: newDay ?? null,
    repeat,
  });
}
