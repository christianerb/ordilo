import "server-only";
import { cardCopy } from "@/lib/agent/card-copy";
import { calendarReadEnabled } from "@/lib/agent/capabilities";
import type { UploadEvent } from "@/lib/agent/upload-event";
import { proposeCalendarAction } from "./calendar-actions";
import type { Config } from "./config";
import type { Backend } from "./job";
import type { Reply } from "./messages";
import { calendarWrites } from "./permissions";

type Job = { id: number; lease: string; event_key: string; binding: string; received_at: string };
type Owner = { actor: string; family: string; scopes?: string[] };
export type CalendarIntent = "calendarStatus" | "calendarPreview";
export function uploadCalendar(client: Backend, config: Config, job: Job, auth: Owner, to: string, doc: string,
  intent: CalendarIntent, language: string, source: string, uploadDraft = false) {
  return async (event?: UploadEvent): Promise<Reply> => {
    const { labels: strings, locale } = await cardCopy("fileCalendar", language, auth.actor);
    if (!auth.scopes?.includes("tasks.read") || !calendarReadEnabled(job.binding))
      return { private: true, text: strings.disabled };
    if (!event) return { private: true, text: strings.unclear };
    const { day, start, end, title, location, additional } = event;
    const respond = (text: string): Reply => ({ private: true, calendarRead: true, text });
    // Match the database's create-time duplicate check. A clash in the same
    // slot is not evidence that this invitation is already on the calendar.
    const { data: rows, error } = await client.from("calendar_events").select("title,document_id")
      .eq("family_id", auth.family).eq("starts_on", day).eq("starts_time", start).abortSignal(AbortSignal.timeout(2500));
    if (error || !rows) return respond(strings.error);
    const when = new Intl.DateTimeFormat(locale, { calendar: "gregory", timeZone: "UTC", dateStyle: "long" })
      .format(new Date(day)) + " · " + start;
    if (rows.some(row => row.document_id === doc || row.title.toLowerCase() === title.toLowerCase()))
      return respond([strings.exists, title, when].join("\n"));
    if (uploadDraft) return respond(strings.pending);
    const allowed = calendarWrites(job.binding, to, auth.scopes);
    if (intent === "calendarStatus" || !allowed)
      return respond([strings.missing, title, when, allowed ? strings.hint : strings.denied].join("\n"));
    if (Date.parse(job.received_at) + 900000 <= Date.now()) return respond(strings.hint);
    const preview = await proposeCalendarAction(client, config, job, auth.family, {
      action: "create", title, day, start, end: end ?? (additional?.marksEnd ? additional.time : undefined), location,
    }, undefined, { language, actor: auth.actor }, { doc, source });
    if (!preview.buttons) return preview;
    const note = additional && additional.label + " · " + additional.time;
    const assumption = !end && !additional?.marksEnd && strings.assumed;
    return { ...preview, text: [preview.text, note, assumption].filter(Boolean).join("\n") };
  };
}
