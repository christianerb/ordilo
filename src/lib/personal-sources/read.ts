import "server-only";
import { z } from "zod";
import { nextBerlinMidnight, startOfBerlinDay } from "@/lib/berlin-date";
import { redactPII, redactSecretsForStorage } from "@/lib/ai/pii-redact";
import { labels, type Source } from "./catalog";

export function personalRequest(text: string): { source: Source | "apple-calendar"; tomorrow: boolean } | undefined {
  const clean = text.trim().toLowerCase().replace(/\s+/gu, " ").replace(/[?!.]+$/u, "");
  const mail = /^(?:(?:zeig(?:e)? mir |habe ich |gibt es )?(?:(?:meine |neue |ungelesene )*(?:mails|e-mails|nachrichten) (?:in|bei|auf) )?|was (?:gibt es neues|ist neu) (?:in|bei) )(gmail|outlook)(?: (?:mail|posteingang|mails|e-mails))?$/u.exec(clean);
  if (mail) return { source: mail[1] === "gmail" ? "gmail" : "outlook", tomorrow: false };
  const calendar = /^(?:(?:was steht |zeig(?:e)? mir )(?:(heute|morgen) )?(?:(?:in meinem |im |meinen ))?)?(google|outlook|apple|iphone)[ -]?kalender(?: (heute|morgen))?(?: an)?$/u.exec(clean);
  if (calendar && !(calendar[1] && calendar[3])) return {
    source: calendar[2] === "google" ? "google-calendar" : calendar[2] === "outlook" ? "outlook-calendar" : "apple-calendar",
    tomorrow: (calendar[1] ?? calendar[3]) === "morgen",
  };
}

const clock = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
const date = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", timeZone: "Europe/Berlin" });
export const safeTitle = (value: string | null | undefined) => {
  if (!value || /(?:passwor[dt]|kennwort|code|\bpin\b|token|login|anmeldung|verifizierung|https?:|www\.|\d{5,})/iu.test(value))
    return "Titel ausgeblendet";
  return redactPII(redactSecretsForStorage(value)).replace(/[\p{Cf}\p{Cc}*_~`]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "Ohne Titel";
};

const google = "https://www.googleapis.com";
const graph = "https://graph.microsoft.com/v1.0/me";
const graphTime = z.object({ dateTime: z.string(), timeZone: z.string() });
const graphEvent = z.object({ subject: z.string().nullish(), start: graphTime, isAllDay: z.boolean(), isCancelled: z.boolean() });
const googleEvent = z.object({ summary: z.string().nullish(), start: z.object({ date: z.string().optional(), dateTime: z.string().optional() }) });
const message = z.object({ subject: z.string().nullish(), receivedDateTime: z.string() });
const gmailHeader = z.object({ name: z.string(), value: z.string() });

function timeLabel(value: string) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? clock.format(time) + " Uhr" : "Zeit fehlt";
}
function mailLine(subject: string | null | undefined, received: number) {
  return (Number.isFinite(received) ? date.format(received) + " " : "") + safeTitle(subject);
}

// Provider URLs are fixed. No message bodies, attendee lists, links or
// attachments enter a model, a conversation turn or the shared family store.
export async function readSource(source: Source, token: string, tomorrow: boolean, now: Date) {
  const signal = AbortSignal.timeout(8000);
  async function get(url: string, params: URLSearchParams) {
    const response = await fetch(url + "?" + params, {
      method: "GET", signal, cache: "no-store", redirect: "error",
      headers: { Authorization: "Bearer " + token, ...(url.startsWith(graph) ? { Prefer: 'outlook.timezone="UTC"' } : {}) },
    });
    if (!response.ok) throw Error("Source unavailable");
    return response.json();
  }
  let lines: string[];
  const mail = source === "gmail" || source === "outlook";
  const start = tomorrow ? nextBerlinMidnight(now.getTime()) : startOfBerlinDay(now.getTime());
  const from = new Date(start).toISOString(), until = new Date(nextBerlinMidnight(start)).toISOString();
  if (source === "gmail") {
    const inbox = "https://gmail.googleapis.com/gmail/v1/users/me/messages";
    const list = await get(inbox, new URLSearchParams([["labelIds","INBOX"],["labelIds","UNREAD"],["maxResults","5"]]));
    const ids = z.object({ messages: z.array(z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]+$/) })).default([]) }).parse(list);
    lines = await Promise.all(ids.messages.slice(0, 5).map(async ({ id }) => {
      const row = await get(inbox + "/" + id, new URLSearchParams({
        format: "metadata", metadataHeaders: "Subject", fields: "internalDate,payload/headers",
      }));
      const data = z.object({ internalDate: z.string(), payload: z.object({ headers: z.array(gmailHeader).default([]) }) }).parse(row);
      return mailLine(data.payload.headers.find(h => h.name.toLowerCase() === "subject")?.value, Number(data.internalDate));
    }));
  } else if (source === "outlook") {
    const result = await get(graph + "/mailFolders/inbox/messages", new URLSearchParams({
      $filter: "isRead eq false", $select: "receivedDateTime,subject", $top: "5",
    }));
    lines = z.object({ value: z.array(message) }).parse(result).value.slice(0, 5)
      .map(row => mailLine(row.subject, Date.parse(row.receivedDateTime)));
  } else if (source === "google-calendar") {
    const result = await get(google + "/calendar/v3/calendars/primary/events", new URLSearchParams({
      timeMin: from, timeMax: until, singleEvents: "true", orderBy: "startTime", maxResults: "8",
      fields: "items(summary,start)", timeZone: "Europe/Berlin",
    }));
    lines = z.object({ items: z.array(googleEvent).default([]) }).parse(result).items.slice(0, 8).map(event =>
      (event.start.date ? "Ganztägig" : Date.parse(event.start.dateTime ?? "") < start ? "Läuft schon" :
        timeLabel(event.start.dateTime ?? "")) + " · " + safeTitle(event.summary));
  } else {
    const result = await get(graph + "/calendarView", new URLSearchParams({
      startDateTime: from, endDateTime: until, $select: "subject,start,isAllDay,isCancelled", $orderby: "start/dateTime", $top: "8",
    }));
    lines = z.object({ value: z.array(graphEvent) }).parse(result).value.filter(row => !row.isCancelled).slice(0, 8).map(row => {
      if (row.start.timeZone !== "UTC") throw Error("Unknown provider time");
      const instant = row.start.dateTime.replace(/Z$/, "") + "Z";
      return (row.isAllDay ? "Ganztägig" : Date.parse(instant) < start ? "Läuft schon" : timeLabel(instant)) + " · " + safeTitle(row.subject);
    });
  }
  const heading = labels[source] + (mail ? " · bis zu 5 ungelesene Mails" : " · " + (tomorrow ? "morgen" : "heute") + " · bis zu 8 Termine");
  return [heading, ...(lines.length ? lines.map(line => "• " + line) : [mail ? "Keine ungelesenen Nachrichten." : "Keine Termine gefunden."])].join("\n");
}
