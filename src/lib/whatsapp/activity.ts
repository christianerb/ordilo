import "server-only";
import { conversationalPilot } from "@/lib/agent/capabilities";
import type { createClient } from "@/lib/supabase/admin";
import type { Inbound, Reply } from "./messages";

const activity = new Map([
  ["upload","Eingang einer Datei bestätigt"],
  ["file","Antwort zu einer Datei gesendet"],
  ["calendar","Rückmeldung zum Kalender gesendet"],
  ["proposal","Vorschlag oder Rückmeldung zu einer Aufgabe gesendet"],
  ["research","Hintergrundrecherche beantwortet"],
  ["reminder","Erinnerung gesendet"],
]);
const when = new Intl.DateTimeFormat("de-DE", {
  timeZone:"Europe/Berlin",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",
});

type Client = ReturnType<typeof createClient>;
type Job = { id: number; lease: string; binding: string | null };
export async function activityReply(client: Client, job: Job, msg: Inbound, scopes: readonly string[]): Promise<Reply | undefined> {
  if (msg.command !== "text" || msg.afterFile || msg.part || msg.run) return;
  const command = msg.text.trim().toLowerCase().replace(/[?!.]+$/u,"");
  const erase = /^(?:lösche meinen aktionsverlauf|aktionsverlauf löschen)$/u.test(command);
  if (!erase && !/^(?:was hast du (?:zuletzt|für mich) gemacht|(?:mein |zeig mir meinen )?aktionsverlauf)$/u.test(command)) return;
  const info = (text: string): Reply => ({ private: true, personalLookup: true, text });
  if (!msg.messageId || msg.forwarded || msg.context || !job.binding ||
      !scopes.includes("tasks.read") || !conversationalPilot(job.binding,msg.to))
    return info("Schreib mir „Aktionsverlauf“ direkt im verbundenen Chat.");
  const { data,error } = await client.rpc("wa_read_activity", { job: job.id, claim: job.lease, erase });
  if (error || !data) return info("Der Aktionsverlauf ist gerade nicht verfügbar.");
  if (erase) return info("Der Aktionsverlauf für diesen Chat ist gelöscht. Eure Dokumente und Aufgaben bleiben erhalten.");
  const entries = data.items.flatMap(({ kind, stamp }) => {
    const label = activity.get(kind);
    return label && Number.isFinite(Date.parse(stamp)) ? [when.format(Date.parse(stamp)) + " · " + label] : [];
  });
  return { ...info(["Dein Aktionsverlauf · bis zu 10 Einträge aus 90 Tagen",
    ...entries, ...(!entries.length ? ["Noch keine Einträge."] : []),
    "Gesendete Rückmeldungen belegen keine Ausführung. Mit „Aktionsverlauf löschen“ entfernst du diese Einträge."].join("\n")),
    activityRead: true, expires: new Date(Date.now()+120000).toISOString() };
}
