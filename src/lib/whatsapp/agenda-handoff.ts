import "server-only";
import { z } from "zod";
import type { handoffLink } from "@/lib/agent/handoff-link";
import { berlinDay } from "@/lib/berlin-date";
import { calendarDates, parseGermanCalendarDate, unsupportedCalendarDate } from "@/lib/agent/calendar-request";
import { calendarReadEnabled, calendarWriteFeatureEnabled, whatsappPilot } from "@/lib/agent/capabilities";
import type { FamilyGraph } from "@/lib/agent/family-graph";
import { mentionsName } from "@/lib/agent/family-names";
import { digest, equals, type Config } from "./config";
import type { Backend } from "./job";
import { calendarWrites } from "./permissions";

type Auth = { actor: string; family: string; scopes: string[] };
type Link = z.infer<typeof handoffLink>;
const columns = "id,title,starts_on,ends_on,starts_time,ends_time,all_day,location,responsible_member_id,created_by,recurrence,document_id";
type Appointment = {
  id: string; title: string; starts_on: string; ends_on: string; starts_time: string | null;
  ends_time: string | null; all_day: boolean; location: string | null;
  responsible_member_id: string | null; created_by: string | null; recurrence: string; document_id: string | null;
};
function sign(config: Config, family: string, event: Appointment) {
  return digest(config, "appointment-handoff", JSON.stringify([family, event]));
}

export function eventLabel(event: Appointment) {
  return [event.title, event.starts_on.split("-").reverse().join("."), event.starts_time?.slice(0, 5)].filter(Boolean).join(" · ");
}

export const handoffStale = "Die Übergabe ist nicht mehr aktuell oder die Freigabe fehlt. Prüfe bitte den Familienkalender. Ich habe nichts geändert.";

// A date alone is not evidence that the speaker meant a particular appointment.
// A possible match can only result in an explicit preview, never a write.
export async function inspectHandoff(client: Backend, config: Config, binding: string, to: string,
  auth: Auth, graph: FamilyGraph, text: string, target: string, received: string) {
  const dates = calendarDates(text);
  if (!dates.length || !calendarReadEnabled(binding)) return;
  // Possible days may help find a conflicting event. They cannot select one
  // for transfer unless the original request identified a single valid day.
  const today = berlinDay(new Date());
  const days = [...new Set(dates.map(([value]) => parseGermanCalendarDate(value, received))
    .filter(day => day >= today))];
  if (!days.length) return;
  const query = client.from("calendar_events").select(columns).eq("family_id", auth.family);
  const { data, error } = await (days.length === 1 ? query.eq("starts_on", days[0]) :
    query.in("starts_on", days)).limit(101);
  if (error || !data || data.length > 100) return { problem: "Ich kann den Kalender gerade nicht sicher prüfen. Bitte versuche es noch einmal." };
  const subjects = graph.members.filter(m => !m.linked_user_id && mentionsName(text, m.name));
  const exact = data.filter(event => mentionsName(text, event.title));
  const matches = exact.length ? exact : data.filter(event =>
    subjects.some(member => mentionsName(event.title, member.name)));
  if (!matches.length) return;
  if (dates.length !== 1 || unsupportedCalendarDate(text))
    return { problem: "Welcher Tag ist gemeint? Bitte schick die Anfrage für einen einzelnen Tag." };
  if (matches.length !== 1) return { problem: "Mehrere Termine passen. Bitte klärt die Zuständigkeit zuerst im Familienkalender." };
  const event = matches[0];
  const owner = graph.members.find(m => m.id === event.responsible_member_id);
  if (owner?.id === target) return;
  if (event.starts_time && event.starts_on === today) {
    const clock = new Intl.DateTimeFormat("de-DE", { hour:"2-digit", minute:"2-digit", timeZone:"Europe/Berlin" }).format(new Date());
    if (event.starts_time.slice(0,5) <= clock) return { problem: "Dieser Termin hat schon begonnen. Bitte prüfe das Datum." };
  }
  if (event.responsible_member_id && owner?.linked_user_id !== auth.actor)
    return { problem: "Für „" + eventLabel(event) + "“ ist " + (owner?.name ?? "jemand anders") +
      " eingetragen. Bitte lass die zuständige Person die Übergabe anfragen. Ich habe niemanden gefragt." };
  if (event.recurrence !== "none" || event.document_id || event.starts_on !== event.ends_on ||
      (!event.responsible_member_id && event.created_by !== auth.actor) ||
      !calendarWrites(binding, to, auth.scopes)) return { problem: "Bitte klärt die Übergabe direkt im Familienkalender. Ich habe niemanden gefragt." };
  return { link: { id: event.id, signature: sign(config, auth.family, event), origin: binding }, event };
}

export async function currentHandoff(client: Backend, config: Config, binding: string, to: string,
  auth: Auth, link: Link) {
  if (!calendarReadEnabled(binding) || !calendarReadEnabled(link.origin) ||
      !whatsappPilot(link.origin) || !calendarWriteFeatureEnabled(link.origin) ||
      !calendarWrites(binding, to, auth.scopes) || !z.uuid().safeParse(link.id).success) return;
  const { data, error } = await client.from("calendar_events").select(columns)
    .eq("family_id", auth.family).eq("id", link.id).maybeSingle();
  if (error || !data || data.starts_on < berlinDay(new Date()) ||
      !equals(sign(config, auth.family, data), link.signature)) return;
  return data;
}
