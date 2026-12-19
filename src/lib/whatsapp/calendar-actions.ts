import "server-only";
import { z } from "zod";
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
  responsibleMemberId: z.uuid().optional(),
});
type Job = { id: number; lease: string; event_key: string; received_at: string };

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
function shiftedEnd(start: string, previous?: z.infer<typeof existing>) {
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
    ...(previous && { id: previous.id, oldDay: day, oldStart: previous.start, oldEnd: previous.end }),
  });
  if (!parsed.success || end <= start) return calendarReply(helpText);
  const command = parsed.data;
  const when = label(command.day) + " von " + start + " bis " + end + " Uhr";
  const ownerNote = action === "create" && input.responsibleName ? " (zuständig: " + input.responsibleName.trim() + ")" : "";
  const change = action === "move"
    ? "vom " + label(day) + " (" + previous!.start + "–" + previous!.end + " Uhr) auf den " + when + " verschieben"
    : "am " + when + (command.repeat !== "none" ? ", " + rhythms[command.repeat] : "") + ownerNote + (action === "delete" ? " löschen" : " eintragen");
  const cipher = seal(config, "calendar:" + job.event_key, command);
  if (await calendarRpc(client, job, "prepare", { cipher }) !== "prepared") return calendarReply(stale);
  const warning = action === "delete" ? "" : await checkSlot(client, family, command);
  const scope = command.repeat === "none" ? "" : "Ich prüfe nur den ersten Termin der Serie. ";
  const button = (op: string, btnTitle: string) => ({
    title: btnTitle,
    id: "cal:" + op + ":" + job.event_key + ":" + digest(config, "calendar", op + ":" + job.event_key),
  });
  return {
    ...calendarReply(scope + warning + "Soll ich „" + command.title + "“ " + change + "?"),
    expires: new Date(Date.parse(job.received_at) + 900000).toISOString(),
    buttons: [
      button("apply", action === "delete" ? "Löschen" : action === "move" ? "Verschieben" : "Eintragen"),
      button("cancel", "Abbrechen"),
    ],
  };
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
  const prefix = calendarPrefix.exec(msg.text);
  if (!prefix) return;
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
