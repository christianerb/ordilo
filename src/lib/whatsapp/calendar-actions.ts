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
const existing = event.extend({ id: z.uuid() });
const draft = event.extend({
  action: z.enum(["create", "move", "delete"]), repeat: z.enum(repeats),
  id: z.uuid().optional(), oldDay: z.iso.date().optional(), oldStart: z.string().optional(), oldEnd: z.string().optional(),
});
type Job = { id: number; lease: string; event_key: string; received_at: string };
const date = (value: string, now: string) => {
  const day = berlinDay(new Date(now));
  if (value === "heute") return day;
  if (value === "morgen") return new Date(Date.parse(day) + 86400000).toISOString().slice(0,10);
  return value.split(".").reverse().join("-");
};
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

export async function calendarAction(client: ReturnType<typeof createClient>, config: Config, job: Job, msg: Inbound, family: string): Promise<Reply | undefined> {
  const reply = (text: string): Reply => ({ private: true, calendarRead: true, calendarWrite: true, text });
  const rpc = async (operation: string, args: { source_key?: string; reply_to?: string; cipher?: string; command?: Record<string,string> }) => {
    const { data, error } = await client.rpc("wa_calendar", { job: job.id, claim: job.lease, operation, ...args });
    if (error) throw Error("Calendar unavailable");
    return data;
  };
  if (msg.command === "button" && msg.button?.startsWith("cal:")) {
    const [,op,key,sig] = msg.button.split(":");
    if (!msg.context || !/^(apply|cancel)$/.test(op) || sig !== digest(config,"calendar",op+":"+key)) return reply(stale);
    const ref = { source_key: key, reply_to: digest(config,"sent",msg.context) };
    const value = await rpc("read",ref);
    if (!value) return reply(stale);
    if (Object.hasOwn(results,value)) return reply(results[value]);
    const command = draft.parse(open(config,"calendar:"+key,value));
    const outcome = await rpc(op,{ ...ref, cipher: value, command });
    return reply(results[outcome] ?? stale);
  }
  if (msg.command !== "text" || msg.part || msg.afterFile) return;
  const prefix = calendarPrefix.exec(msg.text);
  if (!prefix) return;
  const verb = prefix[1];
  const match = /^(.+?)\s+(?:am )?(heute|morgen|\d{2}\.\d{2}\.\d{4})(?: auf (?:den )?(heute|morgen|\d{2}\.\d{2}\.\d{4}))?(?: (?:um|von) (\d{1,2}(?::\d\d)?)(?: uhr)?(?: bis (\d{1,2}(?::\d\d)?)(?: uhr)?)?)?(?: (wöchentlich|alle zwei wochen|monatlich|jährlich))?[.!]?$/iu.exec(msg.text.slice(prefix[0].length));
  if (!match) return;
  const [,title,first,next,from,to,frequency] = match;
  const action = verb?.toLowerCase() === "lösche" ? "delete" : verb ? "move" : "create";
  const day = date(first.toLowerCase(),job.received_at);
  const help = reply("Wie soll der Termin aussehen? Zum Beispiel „Termin Zahnarzt morgen um 15 Uhr“ oder „Verschiebe Termin Zahnarzt morgen auf 22.12.2026 um 16 Uhr“.");
  if (!z.iso.date().safeParse(day).success || (action === "delete" ? from || next : !from) ||
      (action !== "move" && next) || (action !== "create" && frequency)) return help;
  let previous;
  if (action !== "create") {
    const rows = await rpc("lookup",{ command: { day,title } });
    if (!rows) return reply(stale);
    const found = existing.array().safeParse(JSON.parse(rows));
    if (!found.success || found.data.length !== 1) return reply("Ich finde keinen eindeutigen Einzeltermin, den du hier angelegt hast.");
    previous = found.data[0];
  }
  const start = from ? clock(from) : previous!.start;
  const end = to ? clock(to) : shiftedEnd(start, previous);
  const parsed = draft.safeParse({
    action, title: previous?.title ?? title, day: next ? date(next.toLowerCase(),job.received_at) : day,
    start,end, repeat: Object.entries(rhythms).find(([,name]) => name.toLowerCase() === frequency?.toLowerCase())?.[0] ?? "none",
    ...(previous && { id: previous.id, oldDay: day, oldStart: previous.start, oldEnd: previous.end }),
  });
  if (!parsed.success || end <= start) return help;
  const command = parsed.data;
  const when = label(command.day)+" von "+start+" bis "+end+" Uhr";
  const change = action === "move" ? "vom "+label(day)+" ("+previous!.start+"–"+previous!.end+" Uhr) auf den "+when+" verschieben"
    : "am "+when+(frequency ? ", "+rhythms[command.repeat] : "")+(action === "delete" ? " löschen" : " eintragen");
  const cipher = seal(config,"calendar:"+job.event_key,command);
  if (await rpc("prepare",{ cipher }) !== "prepared") return reply(stale);
  const warning = action === "delete" ? "" : await checkSlot(client, family, command);
  const scope = command.repeat === "none" ? "" : "Ich prüfe nur den ersten Termin der Serie. ";
  const button = (op: string,title: string) => ({ title,id: "cal:"+op+":"+job.event_key+":"+digest(config,"calendar",op+":"+job.event_key) });
  return { ...reply(scope+warning+"Soll ich „"+command.title+"“ "+change+"?"), expires: new Date(Date.parse(job.received_at)+900000).toISOString(),
    buttons: [button("apply",action === "delete" ? "Löschen" : action === "move" ? "Verschieben" : "Eintragen"),button("cancel","Abbrechen")] };
}
