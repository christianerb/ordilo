import "server-only";
import { cardCopy } from "@/lib/agent/card-copy";
import { calendarReadEnabled } from "@/lib/agent/capabilities";
import type { UploadEvent } from "@/lib/agent/upload-event";
import { berlinDay } from "@/lib/berlin-date";
import { proposeCalendarAction } from "./calendar-actions";
import type { Config } from "./config";
import type { Backend } from "./job";
import type { Reply } from "./messages";
import { calendarWrites } from "./permissions";

type Job = { id: number; lease: string; event_key: string; binding: string; received_at: string };
type Owner = { actor: string; family: string; scopes?: string[] };
export type CalendarIntent = "calendarStatus" | "calendarPreview";

type Upload = { doc: string; source: string };
// Shows the card that is already open for this file again, with any
// correction the speaker made in the meantime.
type Redisplay = () => Promise<Reply>;

const respond = (text: string): Reply => ({ private: true, calendarRead: true, text });

// Match the database's create-time duplicate check. A clash in the same
// slot is not evidence that this invitation is already on the calendar.
async function isListed(client: Backend, family: string, doc: string, event: UploadEvent) {
  const { data, error } = await client.from("calendar_events").select("title,document_id")
    .eq("family_id", family).eq("starts_on", event.day).eq("starts_time", event.start).abortSignal(AbortSignal.timeout(2500));
  if (error || !data) return;
  const titles = [event.title, event.heading].map(title => title?.toLowerCase());
  return data.some(row => row.document_id === doc || titles.includes(row.title.toLowerCase()));
}

const finish = ({ end, additional }: UploadEvent) => end ?? (additional?.marksEnd ? additional.time : undefined);

function over(event: UploadEvent, now = new Date()) {
  const today = berlinDay(now);
  if (event.day !== today) return event.day < today;
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const end = finish(event);
  return (end ? minutes(end) : minutes(event.start) + 60) <= minutes(new Intl.DateTimeFormat("en-GB",
    { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now));
}

function propose(client: Backend, config: Config, job: Job, auth: Owner, file: Upload, event: UploadEvent, language: string,
  ask?: { question: string; decline: string }) {
  const { title, day, start, location } = event;
  return proposeCalendarAction(client, config, job, auth.family,
    { action: "create", title, day, start, end: finish(event), location }, undefined, { language, actor: auth.actor, ask }, file);
}

// Closes a summary of the file with the one useful next step. A past or
// already saved event only gets a statement, never a button.
export function offerEvent(client: Backend, config: Config, job: Job, auth: Owner, to: string, file: Upload,
  language: string, redisplay?: Redisplay) {
  return async (event?: UploadEvent, missing?: "day" | "time"): Promise<Reply | undefined> => {
    if (!calendarReadEnabled(job.binding) || !calendarWrites(job.binding, to, auth.scopes ?? [])) return;
    const { labels: strings } = await cardCopy("fileCalendar", language, auth.actor);
    if (!event) return missing && { private: true, text: missing === "day" ? strings.noDay : strings.noTime };
    if (over(event)) return { private: true, text: strings.past };
    const listed = await isListed(client, auth.family, file.doc, event);
    if (listed === undefined) return respond(strings.error);
    if (listed) return respond(strings.listed);
    if (redisplay) return redisplay();
    const card = await propose(client, config, job, auth, file, event, language,
      { question: strings.ask, decline: strings.decline });
    return card.buttons && !finish(event) ? { ...card, text: card.text + " " + strings.assumed } : card;
  };
}

export function uploadCalendar(client: Backend, config: Config, job: Job, auth: Owner, to: string, file: Upload,
  intent: CalendarIntent, language: string, { redisplay, once }: { redisplay?: Redisplay; once?: boolean } = {}) {
  return async (event?: UploadEvent): Promise<Reply> => {
    const { labels: strings, locale } = await cardCopy("fileCalendar", language, auth.actor);
    if (!auth.scopes?.includes("tasks.read") || !calendarReadEnabled(job.binding))
      return { private: true, text: strings.disabled };
    if (!event) return { private: true, text: strings.unclear };
    const { day, start, title, additional } = event;
    const listed = await isListed(client, auth.family, file.doc, event);
    if (listed === undefined) return respond(strings.error);
    const when = new Intl.DateTimeFormat(locale, { calendar: "gregory", timeZone: "UTC", dateStyle: "long" })
      .format(new Date(day)) + " · " + start;
    if (listed) return respond([strings.exists, title, when].join("\n"));
    const allowed = calendarWrites(job.binding, to, auth.scopes);
    if (redisplay) {
      if (intent === "calendarStatus" || !allowed) return respond(strings.pending);
      const card = await redisplay();
      return card.buttons ? { ...card, text: strings.tap + "\n\n" + card.text } : card;
    }
    const status = intent === "calendarStatus" && strings.missing;
    const late = status && over(event) && strings.past;
    if (!allowed || once || late)
      return respond([strings.missing, title, when, allowed ? late : strings.denied].filter(Boolean).join("\n"));
    const preview = await propose(client, config, job, auth, file, event, language);
    if (!preview.buttons) return preview;
    const note = additional && additional.label + " · " + additional.time;
    const assumption = !finish(event) && strings.assumed;
    return { ...preview, text: [status, preview.text, note, assumption].filter(Boolean).join("\n") };
  };
}
