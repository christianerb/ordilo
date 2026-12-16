import "server-only";
import { memoryCommand } from "@/lib/agent/memory";
import { type HolidayRequest, holidayIntent, holidayRequest, hamburgCalendar, researchHamburg } from "@/lib/agent/school-holidays";
import { conversationalPilot, extendedPilot } from "@/lib/agent/capabilities";
import { hasAiDataSharingConsent } from "@/lib/ai/consent";
import type { createClient } from "@/lib/supabase/admin";
import { digest, equals, type Config } from "./config";
import type { Inbound, Reply } from "./messages";
import { memoryStore } from "./memory";

const reply = (text: string): Reply => ({ private: true, text });
const stale = reply("Der Vorschlag ist abgelaufen. Frag mich bitte noch mal nach den Ferien.");
const showDay = (day: string) => new Intl.DateTimeFormat("de-DE", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
}).format(new Date(day));

export async function holidays(client: ReturnType<typeof createClient>, config: Config,
  job: { id: number; lease: string; event_key: string; binding: string; received_at: string },
  auth: { actor: string; family: string; scopes: string[] }, msg: Inbound,
  previous?: Omit<HolidayRequest, "write">): Promise<Reply | undefined> {
  if (msg.part || !extendedPilot(job.binding, msg.to)) return;
  const lease = { job: job.id, claim: job.lease };
  const button = (decision: string, key: string) => {
    const value = "holiday:" + decision + ":" + key;
    return value + ":" + digest(config, "holiday", value);
  };
  if (msg.command === "button" && msg.button?.startsWith("holiday:")) {
    const match = /^holiday:(confirm|cancel):([a-f0-9]{64}):[a-f0-9]{64}$/.exec(msg.button);
    if (!match || !msg.context || !equals(msg.button, button(match[1], match[2]))) return stale;
    const { data, error } = await client.rpc("wa_holiday", {
      ...lease, operation: match[1], source_key: match[2], reply_to: digest(config, "sent", msg.context),
    });
    if (error) throw new Error("Calendar decision failed");
    if (data?.result === "saved") return reply("Die Ferien stehen jetzt als ganztägiger Zeitraum im Familienkalender.");
    if (data?.result === "exists") return reply("Die Ferien stehen schon in eurem Kalender. Ich habe nichts doppelt eingetragen.");
    if (data?.result === "cancelled") return reply("Alles klar, ich lasse den Kalender so.");
    return stale;
  }
  if (msg.command !== "text" || memoryCommand(msg.text)) return;
  const intent: ReturnType<typeof holidayIntent> = previous ? { request: holidayRequest.parse({ ...previous, write: true }), hamburg: true, other: false }
    : holidayIntent(msg.text, job.received_at);
  const place = !previous && /^(?:wir (?:sind|wohnen) in |in )?Hamburg[.!]?$/i.test(msg.text.trim());
  if (!previous && (!intent || msg.context) && !place) return;
  if (!place && conversationalPilot(job.binding, msg.to) && auth.scopes.includes("tasks.read") &&
      !intent?.request?.write && !/\b(eintragen|trag|trage|speicher|planen? ein|kalender ein)\b/i.test(msg.text)) return;
  if (!await hasAiDataSharingConsent(auth.actor, client)) return reply("Für den Chat brauche ich deine KI-Einwilligung in Ordilo.");
  if (intent?.question) return reply(intent.question);
  if (intent?.other) return reply("Für diesen Ort habe ich noch keine geprüfte Ferienquelle. Für Hamburg kann ich direkt nachschauen.");
  let request = intent?.request;
  if (place) {
    const { data, error } = await client.rpc("wa_holiday", { ...lease, operation: "place",
      reply_to: msg.context ? digest(config, "sent", msg.context) : undefined });
    if (error) throw new Error("Cannot read holiday context");
    if (!data) return;
    request = holidayRequest.parse({ name: data.name, write: data.write, year: data.year });
  }
  if (!request) return;
  async function prepare(offer: Record<string, unknown>) {
    const { data, error } = await client.rpc("wa_holiday", { ...lease, operation: "prepare", offer });
    if (error) throw new Error("Cannot prepare holiday");
    return !!data;
  }
  if (!place && !intent?.hamburg && !await memoryStore(client, config, job, auth).hamburg()) {
    if (!await prepare({ ...request, kind: "place" })) return stale;
    return reply("Für welches Bundesland soll ich die " + request.name + " nachschauen?");
  }
  const range = await researchHamburg(request, job.received_at).catch(() => undefined);
  const source = "\n\nStadt Hamburg · " + hamburgCalendar;
  if (!range) return reply("Ich konnte die " + request.name + " für diesen Zeitraum gerade nicht sicher bestätigen. Der Kalender bleibt unverändert." + source);
  const details = "In Hamburg sind die " + request.name + " vom " + showDay(range.start) + " bis einschließlich " + showDay(range.end) + ".";
  if (!request.write) return reply(details + source);
  if (!await prepare({ kind: "confirm", name: request.name, ...range })) return stale;
  return { ...reply(details + " Soll ich den ganzen Zeitraum in euren Familienkalender eintragen?" + source),
    buttons: [{ id: button("confirm", job.event_key), title: "Eintragen" },
      { id: button("cancel", job.event_key), title: "Abbrechen" }] };
}
