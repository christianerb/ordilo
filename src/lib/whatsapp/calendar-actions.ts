import "server-only";
import { z } from "zod";
import { calendarPrefix } from "./permissions";
import { calendarLocation } from "@/lib/agent/contracts";
import { checkSlot } from "@/lib/agent/availability";
import { calendarDates, hasCalendarTask, parseGermanCalendarDate, unsupportedCalendarDate } from "@/lib/agent/calendar-request";
import type { createClient } from "@/lib/supabase/admin";
import { digest, open, seal, type Config } from "./config";
import { cardCopy, fillCopy } from "@/lib/agent/card-copy";
import { languageTag } from "@/lib/agent/locale";
import { appointment } from "@/lib/agent/appointment-labels";
import type { Inbound, Reply } from "./messages";

const repeats = ["none","weekly","biweekly","monthly","yearly"] as const;
const rhythms = { none: "", weekly: appointment.weekly, biweekly: appointment.biweekly,
  monthly: appointment.monthly, yearly: appointment.yearly };
const event = z.object({
  title: z.string().trim().min(1).max(160), day: z.iso.date(),
  start: z.iso.time({ precision: -1 }).nullable(), end: z.iso.time({ precision: -1 }).nullable(),
});
const existing = event.extend({ location: calendarLocation.nullish(), id: z.uuid(), responsibleMemberId: z.uuid().nullable().optional() });
const draft = event.extend({
  locale: languageTag.optional(),
  location: calendarLocation.optional(),
  taskSource: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  action: z.enum(["create", "move", "delete"]), repeat: z.enum(repeats),
  id: z.uuid().optional(), oldDay: z.iso.date().optional(), oldStart: z.string().nullish(), oldEnd: z.string().nullish(),
  responsibleMemberId: z.uuid().optional(), responsibleName: z.string().trim().optional(),
}).refine(({ start, end }) => start === null ? end === null : end !== null && start < end);
type Job = { attempts?: number; id: number; lease: string; event_key: string; received_at: string };

export type CalendarProposalInput = {
  action: "create" | "move" | "delete";
  title: string;
  day: string;
  location?: string | null;
  start?: string | null;
  end?: string | null;
  newDay?: string | null;
  repeat?: (typeof repeats)[number] | null;
  responsibleMemberId?: string | null;
  responsibleName?: string | null;
};

export { parseGermanCalendarDate };

const clock = (s: string) => (s.includes(":") ? s : s + ":00").padStart(5,"0");
const minutes = (time: string) => Number(time.slice(0,2))*60 + Number(time.slice(3));
function shiftedEnd(start: string, previous?: { start: string | null; end: string | null }) {
  const duration = previous?.start && previous.end ? minutes(previous.end) - minutes(previous.start) : 60;
  const end = minutes(start) + duration;
  return clock(Math.floor(end/60)+":"+String(end%60).padStart(2,"0"));
}
const label = (day: string) => day.split("-").reverse().join(".");
const resultKeys = ["created", "moved", "deleted", "cancelled", "exists"] as const;
function receipt(status: unknown, labels = appointment) {
  const key = resultKeys.find(key => key === status);
  return key && labels[key];
}
const stale = "Der Vorschlag ist nicht mehr gültig. Schick mir den Termin bitte noch mal.";
const helpText = "Wie heißt der Termin und an welchem Tag ist er? Für einen ganztägigen Termin reicht zum Beispiel „Termin Schulfest morgen“.";

function calendarReply(text: string): Reply {
  return { private: true, calendarRead: true, calendarWrite: true, text };
}

async function calendarRpc(
  client: ReturnType<typeof createClient>,
  job: Job,
  operation: string,
  args: { source_key?: string; reply_to?: string; cipher?: string; command?: Record<string, string | null> },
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
  input: CalendarProposalInput, taskSource?: string, copy?: { language?: string; actor: string },
): Promise<Reply> {
  const { action, title, day } = input;
  const from = input.start ?? undefined;
  const to = input.end ?? undefined;
  const next = input.newDay ?? undefined;
  const repeat = input.repeat ?? "none";

  if (!z.iso.date().safeParse(day).success || (action === "delete" && (from || to)) ||
      (action === "move" && !from && !next) ||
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
  const start = from ? clock(from) : previous?.start ?? null;
  const end = start && (to ? clock(to) : shiftedEnd(start, previous));
  const responsibleMemberId = action === "create"
    ? (input.responsibleMemberId ?? undefined)
    : (previous?.responsibleMemberId ?? undefined);
  const parsed = draft.safeParse({
    action,
    title: previous?.title ?? title,
    taskSource,
    location: (previous ? previous.location : input.location) ?? undefined,
    day: next ?? day,
    start,
    end,
    repeat,
    ...(responsibleMemberId ? { responsibleMemberId } : {}),
    ...(action === "create" && input.responsibleName ? { responsibleName: input.responsibleName } : {}),
    ...(previous && { id: previous.id, oldDay: day, oldStart: previous.start, oldEnd: previous.end }),
  });
  if (!parsed.success) return calendarReply(start
    ? "Von wann bis wann geht „" + title + "“ am " + label(next ?? day) + "? Start und Ende müssen am selben Tag liegen."
    : helpText);
  return previewCalendar(client, config, job, family, parsed.data, undefined, copy);
}

type Draft = z.infer<typeof draft>;
type Reference = { source_key: string; reply_to?: string };
type Pending = { ref: Reference; command: Draft };
type Revision = {
  title?: string | null; location?: string | null;
  day?: string | null; start?: string | null; end?: string | null;
  repeat?: (typeof repeats)[number] | null; assignee?: string | null;
  responsible?: { id: string; name: string };
};

async function previewCalendar(
  client: ReturnType<typeof createClient>, config: Config, job: Job, family: string,
  command: Draft, ref?: Reference | "resume", copy?: { language?: string; actor: string },
): Promise<Reply> {
  const { action, day, start, end } = command;
  const { labels, locale } = await cardCopy("appointment", copy?.language ?? command.locale, copy?.actor);
  const date = (value: string) => locale === "de" ? label(value) :
    new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC", calendar: "gregory" }).format(new Date(value));
  let when = start && end ? fillCopy(labels.time, { date: date(day), start, end }) : date(day) + " " + labels.allDay;
  if (command.repeat !== "none") when += ", " + (locale === "de" ? rhythms : labels)[command.repeat];
  if (action === "create" && command.responsibleName)
    when += " (" + fillCopy(labels.owner, { name: command.responsibleName }) + ")";
  const place = command.location ? "\n" + fillCopy(labels.place, { place: command.location }) : "";
  const oldTime = command.oldStart && command.oldEnd
    ? fillCopy(labels.range, { start: command.oldStart, end: command.oldEnd }) : labels.allDay;
  const question = action === "move"
    ? fillCopy(labels.askMove, { title: command.title, previous: date(command.oldDay!) + " (" + oldTime + ")", when })
    : fillCopy(action === "delete" ? labels.askDelete : labels.askCreate, { title: command.title, when });
  const warning = action === "delete" || !start || !end ? "" :
    await checkSlot(client, family, { day, start, end, id: command.id }, labels);
  if (ref !== "resume") {
    const cipher = seal(config, "calendar:" + job.event_key, { ...command, locale });
    if (await calendarRpc(client, job, ref ? "revise" : "prepare", { ...ref, cipher }) !== "prepared") return calendarReply(stale);
  }
  const scope = command.repeat === "none" || !start ? "" : labels.first + " ";
  const button = (op: string, btnTitle: string) => ({
    title: btnTitle,
    id: "cal:" + op + ":" + job.event_key + ":" + digest(config, "calendar", op + ":" + job.event_key),
  });
  return {
    ...calendarReply(scope + warning + question + place),
    refs: action === "delete" ? undefined : {
      calendarDraft: true, calendarTask: command.taskSource, visible: [], more: false, filter: { match: null, from: null, through: null },
    },
    expires: new Date(Date.parse(job.received_at) + 900000).toISOString(),
    buttons: [
      button("apply", labels[action]),
      button("cancel", labels.cancel),
    ],
  };
}

// Keep IDs, the old event snapshot and the signed button reference server-side.
export async function pendingCalendar(
  client: ReturnType<typeof createClient>, config: Config, job: Job, msg: Inbound, source?: string, linkedReply?: string,
): Promise<Pending | undefined> {
  if (msg.command !== "text" || msg.part || msg.afterFile || msg.forwarded || msg.run) return;
  const reply_to = msg.context ? digest(config, "sent", msg.context) : linkedReply;
  const value = await calendarRpc(client, job, "followup", { source_key: source, reply_to });
  if (!value) return;
  const saved = z.object({ source: z.string(), cipher: z.string() }).parse(JSON.parse(value));
  if (source && saved.source !== source) return;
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
      (patch.location && patch.location !== command.location) ||
      (patch.repeat && patch.repeat !== command.repeat) || patch.assignee)))
    return calendarReply("Beim Verschieben kann ich nur Datum und Uhrzeit ändern.");
  const { responsible } = patch;
  if (patch.assignee && !responsible)
    return calendarReply("Wen genau meinst du? Bitte nenne den vollen Namen aus eurer Familie. Antworte dafür direkt auf den Vorschlag.");
  const start = patch.start ?? command.start;
  const end = patch.end ?? (patch.start ? shiftedEnd(patch.start, command) : command.end ?? (start && shiftedEnd(start)));
  const next = draft.safeParse({
    ...command, title: patch.title ?? command.title, day: patch.day ?? command.day,
    location: patch.location ?? command.location,
    start, end,
    repeat: patch.repeat ?? command.repeat,
    ...(responsible && { responsibleMemberId: responsible.id, responsibleName: responsible.name }),
  });
  if (!next.success)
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
    const previous = receipt(value);
    if (previous) return calendarReply(previous);
    const { locale, ...command } = draft.parse(open(config,"calendar:"+key,value));
    const outcome = await calendarRpc(client, job, op, { ...ref, cipher: value, command });
    // Button clicks may reuse checked labels but never pay for translation.
    const { labels } = await cardCopy("appointment", locale);
    return calendarReply(receipt(outcome, labels) ?? stale);
  }
  if (msg.command !== "text" || msg.part || msg.afterFile) return;
  // Recover the exact replacement before either the local parser or the
  // general dialog can apply the request a second time.
  const resumed = await resumeCalendar(client, config, job, family);
  if (resumed) return resumed;
  // Only the explicit command form lives here. Free text must first
  // be interpreted with the authorized open preview in the dialog.
  if (!calendarPrefix.test(msg.text)) return;
  if (hasCalendarTask(msg.text)) return;
  const command = parseCalendarCommand(msg.text, job.received_at);
  if (command) return proposeCalendarAction(client, config, job, family, command);
}

export function parseCalendarCommand(text: string, received: string) {
  const prefix = calendarPrefix.exec(text);
  if (!prefix || unsupportedCalendarDate(text)) return;
  const verb = prefix[1]?.toLowerCase();
  const action = verb === "lösche" ? "delete" : verb ? "move" : "create";
  const body = text.slice(prefix[0].length).trim().replace(/\s+/gu, " ");
  const [first, next, extra] = calendarDates(body);
  if (!first || extra || !body.slice(0, first.index).endsWith(" ")) return;
  const title = body.slice(0, first.index).replace(/ (?:am )?$/iu, "");
  const day = parseGermanCalendarDate(first[0], received);
  const after = first.index + first[0].length;
  if (next && (action !== "move" || !/^ auf (?:den )?$/iu.test(body.slice(after, next.index)))) return;
  const newDay = next ? parseGermanCalendarDate(next[0], received) : null;
  let rest = body.slice(next ? next.index + next[0].length : after).replace(/^[, ]+|[.!]$/gu, "").trim();
  const frequency = /(?:^| )(wöchentlich|alle zwei wochen|monatlich|jährlich)$/iu.exec(rest);
  const repeat = repeats.find(key => rhythms[key].toLowerCase() === frequency?.[1].toLowerCase()) ?? "none";
  if (frequency) rest = rest.slice(0, frequency.index).trim();
  if (action === "create")
    rest = rest.replace(/(?:^|[, ]+)(?:ganztägig|ohne uhrzeit|(?:uhr)?zeit (?:ist )?(?:noch )?(?:offen|unbekannt|unklar|egal))$/iu, "");

  // A standalone house number must stay part of the address.
  const range = /(?:^|[, ]+)(?:(?:um|von) )?(\d{1,2}(?::\d\d)?)(?: uhr)?\s*(?:bis|[-–—])\s*(\d{1,2}(?::\d\d)?)(?: uhr)?(?=$|[, ])/iu.exec(rest);
  const addressNumbers = range && range.index > 0 && !/[:\p{L}]/u.test(range[0]);
  const time = addressNumbers ? undefined : range ?? /(?:^|[, ]+)(?:(?:um|von) (\d{1,2}(?::\d\d)?)(?: uhr)?|(\d{1,2}:\d\d)(?: uhr)?)(?=$|[, ])/iu.exec(rest);
  const from = time?.[1] ?? time?.[2];
  if (time) rest = (rest.slice(0, time.index) + " " + rest.slice(time.index + time[0].length)).replace(/^[, ]+|[, ]+$/gu, "");
  const location = action === "create" && rest ? /^(?:im|in|bei|am) (.+)$/iu.exec(rest)?.[1] : undefined;
  if (rest && (!location || /\b(?:um|von|bis|uhr|uhrzeit|aufgabe)\b|\d:\d/iu.test(location))) return;
  return { action, title, day, newDay, repeat, location,
    start: from ? clock(from) : null, end: time && range ? clock(range[2]) : null } as const;
}
