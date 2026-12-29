import "server-only";
import { cardCopy, fillCopy } from "@/lib/agent/card-copy";
import type { Context } from "@/lib/agent/context";
import { remember } from "@/lib/agent/conversation";
import { type BreakRequest, type BreakPeriod, holidayRequest, researchHamburg } from "@/lib/agent/school-holidays";
import { calendarWrites } from "./permissions";
import { extendedPilot } from "@/lib/agent/capabilities";
import { hasAiDataSharingConsent } from "@/lib/ai/consent";
import type { createClient } from "@/lib/supabase/admin";
import { digest, equals, type Config } from "./config";
import type { Inbound, Reply } from "./messages";

const reply = (text: string): Reply => ({ private: true, text });
const stale = reply("Der Vorschlag ist abgelaufen. Frag mich bitte noch mal nach den Ferien.");
// Keep the masked request only in encrypted context. The open question
// must still match sender, grants, quote and time window in the database.
export async function pendingBreak(client:ReturnType<typeof createClient>,
  source:{job:number;claim:string;reply_to?:string},
  {language,plan}:NonNullable<Context["holidayPlace"]>, revision:string|null) {
  const { data, error } = await client.rpc("wa_holiday", { ...source, operation:"place" });
  if (error || data?.kind !== "place") return;
  const {name,year,write} = holidayRequest.parse({name:data.name,year:data.year,write:data.write});
  const purpose:BreakPeriod["purpose"] = write ? "preview" : data.plan === true ? "plan" : "dates";
  if (purpose === "plan") {
    if (!plan || plan.revision !== revision) return;
    return {name,year,purpose,language,original:{text:plan.text,at:plan.at}};
  }
  return {name,year,purpose,language};
}

type Lookup = { request:BreakRequest; unavailable?:boolean; language:string; once:boolean; home?:string; revision:string|null };

export async function holidays(client: ReturnType<typeof createClient>, config: Config,
  job: { id: number; lease: string; event_key: string; binding: string; received_at: string },
  auth: { actor: string; family: string; scopes: string[] }, msg: Inbound,
  lookup?: Lookup): Promise<Reply | undefined> {
  if (msg.part || !extendedPilot(job.binding, msg.to)) return;
  const lease = { job: job.id, claim: job.lease };
  const button = (decision: string, key: string, locale?:string) => {
    const value = "holiday:" + decision + ":" + key + (locale ? ":" + locale : "");
    return value + ":" + digest(config, "holiday", value);
  };
  if (msg.command === "button" && msg.button?.startsWith("holiday:")) {
    const match = /^holiday:(confirm|cancel):([a-f0-9]{64})(?::([A-Za-z0-9-]{2,30}))?:[a-f0-9]{64}$/.exec(msg.button);
    if (!match || !msg.context || !equals(msg.button, button(match[1], match[2], match[3]))) return stale;
    if (match[1] === "confirm" && !calendarWrites(job.binding, msg.to, auth.scopes)) return stale;
    const { data, error } = await client.rpc("wa_holiday", {
      ...lease, operation: match[1], source_key: match[2], reply_to: digest(config, "sent", msg.context),
    });
    if (error) throw new Error("Calendar decision failed");
    const { labels } = await cardCopy("holidays",match[3]);
    if (data?.result === "saved") return reply(labels.saved);
    if (data?.result === "exists") return reply(labels.exists);
    if (data?.result === "cancelled") return reply(labels.cancelled);
    return stale;
  }
  if (!lookup || msg.command !== "text" || msg.forwarded || msg.run || msg.afterFile ||
      !auth.scopes.includes("tasks.read") || !await hasAiDataSharingConsent(auth.actor, client)) return;
  const {request: query, language, once} = lookup;
  const {labels, locale} = await cardCopy("holidays",language,auth.actor);
  if (query.region === "other") return reply(labels.other);
  if (query.purpose === "region") return stale;
  const request = holidayRequest.parse({name:query.name,year:query.year,write:query.purpose === "preview"});
  if (request.write && (once || !calendarWrites(job.binding,msg.to,auth.scopes))) return reply(labels.denied);
  async function prepare(offer: Record<string, unknown>) {
    const { data, error } = await client.rpc("wa_holiday", { ...lease, operation: "prepare", offer });
    return !error && !!data;
  }
  const name = labels[request.name];
  if (query.region === "unspecified" && lookup.home !== "Hamburg") {
    const question = reply(fillCopy(labels.area,{name}));
    if (once) return question;
    if (!await prepare({ ...request, kind:"place", plan:query.purpose === "plan" })) return stale;
    const plan = query.purpose === "plan" ? {
      text: remember(msg.text,"",lookup.revision).exchange.question,
      at: new Date(job.received_at).toISOString(),
      revision: lookup.revision,
    } : undefined;
    return { ...question, refs:{visible:[], more:false, filter:{match:null,from:null,through:null}, holidayPlace:{language,plan}} };
  }
  const range = lookup.unavailable ? undefined : await researchHamburg(request, job.received_at).catch(() => undefined);
  if (!range) return reply(fillCopy(labels.unavailable,{name}));
  const dates = new Intl.DateTimeFormat(locale,{day:"numeric",month:"long",year:"numeric",timeZone:"UTC",calendar:"gregory"});
  const details = fillCopy(labels.dates,{name,start:dates.format(new Date(range.start)),end:dates.format(new Date(range.end))});
  if (!request.write) {
    if (once) return reply(details);
    const refs = remember(msg.text,details,lookup.revision);
    refs.exchange.received = new Date(job.received_at).toISOString();
    refs.exchange.language = language;
    refs.exchange.holiday = {name:request.name,year:Number(range.start.slice(0,4))};
    return { ...reply(details), refs };
  }
  if (!await prepare({ kind: "confirm", name: request.name, ...range })) return stale;
  return { ...reply(details + " " + labels.question),
    buttons: [{ id: button("confirm", job.event_key,locale === "de" ? undefined : locale), title:labels.confirm },
      { id: button("cancel", job.event_key,locale === "de" ? undefined : locale), title:labels.cancel }] };
}
