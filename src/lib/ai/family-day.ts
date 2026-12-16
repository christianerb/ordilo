import { eventOccursOn, type EventOccurrenceSource } from "@/lib/calendar";
import { redactPII, redactSecretsForStorage } from "./pii-redact";
import type { ToolContext } from "./tools";

type Day = "heute" | "morgen" | "übermorgen";
type Scope = "calendar" | "tasks" | "both";
type Request = { day: Day; scope: Scope };
type Message = { role: string; content: string };

function clean(text: string) {
  return text.toLocaleLowerCase("de").trim().replace(/[?.!]+$/, "").replace(/\s+/g, " ");
}

function explicit(text: string): Request | null {
  const match = /^(?:was (?:steht|liegt) (heute|morgen|übermorgen)(?: bei uns| für uns)? an|was (?:steht|haben wir) (heute|morgen|übermorgen) im (kalender|plan)|welche (termine|aufgaben) (?:haben wir|stehen) (heute|morgen|übermorgen)(?: an)?)$/.exec(clean(text));
  if (!match) return null;
  const noun = match[3] || match[4];
  return {
    day: (match[1] || match[2] || match[5]) as Day,
    scope: noun === "aufgaben" ? "tasks" : noun === "termine" || noun === "kalender" ? "calendar" : "both",
  };
}

// A bare "Und morgen?" may equally refer to the weather or a school letter.
// Only carry scope through a continuous chain of explicit family-plan turns.
export function dayRequest(question: string, history: Message[]): Request | null {
  const direct = explicit(question);
  if (direct) return direct;
  const followUp = /^und (heute|morgen|übermorgen)$/;
  const day = followUp.exec(clean(question))?.[1] as Day | undefined;
  if (!day) return null;
  for (const message of [...history].reverse()) {
    if (message.role !== "user" || followUp.test(clean(message.content))) continue;
    const anchor = explicit(message.content);
    return anchor ? { ...anchor, day } : null;
  }
  return null;
}

export function familyDate(offset = 0, now = new Date()) {
  const today = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  const date = new Date(today + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

type Assignment = { id: string; assigned_to: string | null };

export async function assignmentLabels(ctx: ToolContext, tasks: Assignment[]) {
  const assigned = tasks.filter((task) => task.assigned_to);
  const labels = new Map<string, string>();
  if (!assigned.length) return labels;
  const [people, accepted] = await Promise.all([
    ctx.client.from("family_members").select("id, name, linked_user_id").eq("family_id", ctx.familyId),
    ctx.client.from("task_acceptances").select("task_id, member_id, user_id").eq("family_id", ctx.familyId)
      .in("task_id", assigned.map((task) => task.id)),
  ]);
  if (people.error || accepted.error) return labels;
  const owners = new Map(people.data?.map((row) => [row.id, row]));
  const receipts = new Map(accepted.data?.map((row) => [row.task_id, row]));
  for (const task of assigned) {
    const member = task.assigned_to && owners.get(task.assigned_to);
    if (!member || !member.name) continue;
    const receipt = receipts.get(task.id);
    const taken = receipt?.member_id === member.id && receipt.user_id === member.linked_user_id;
    labels.set(task.id, taken ? `${member.name} hat übernommen` : `für ${member.name} vorgesehen`);
  }
  return labels;
}

function plain(value: string) {
  return redactPII(redactSecretsForStorage(value)).replace(/[\r\n\t*_<>\[\]`#]/g, " ").replace(/\s+/g, " ").trim();
}

/** Strictly read-only. Never answer from a partial calendar or failed query. */
export async function familyDayAnswer(request: Request, ctx: ToolContext): Promise<string | null> {
  const { day, scope } = request;
  const date = familyDate({ heute: 0, morgen: 1, übermorgen: 2 }[day]);
  const [appointments, due] = await Promise.all([
    scope === "tasks" ? null : ctx.client.from("calendar_events")
      .select("title, starts_on, ends_on, all_day, starts_time, recurrence, recurrence_until, recurrence_exceptions")
      .eq("family_id", ctx.familyId).lte("starts_on", date).or(`ends_on.gte.${date},recurrence.neq.none`).limit(501),
    scope === "calendar" ? null : ctx.client.from("tasks").select("id, title, assigned_to")
      .eq("family_id", ctx.familyId).eq("confirmed", true).eq("status", "open").eq("due_date", date).limit(11),
  ]);
  if ((appointments && (!appointments.data || appointments.error || appointments.data.length > 500))
      || (due && (!due.data || due.error))) return null;
  const rows = appointments?.data ?? [];
  const events: (typeof rows[number] & { startsToday: boolean })[] = [];
  for (const row of rows) {
    const event = { ...row, recurrence_exceptions: row.recurrence_exceptions ?? [] } as EventOccurrenceSource;
    if (event.recurrence === "none") {
      if (eventOccursOn(event, date)) events.push({ ...row, startsToday: event.starts_on === date });
      continue;
    }
    // Search for actual starts, including the previous month/year. A skipped
    // start cancels the entire occurrence. Leave long spans to the full tool.
    const duration = (Date.parse(event.ends_on) - Date.parse(event.starts_on)) / 86_400_000;
    if (!Number.isInteger(duration) || duration < 0 || duration > 31) return null;
    const startOnly = { ...event, ends_on: event.starts_on };
    for (let offset = 0; offset <= duration; offset++) {
      const start = new Date(Date.parse(date) - offset * 86_400_000).toISOString().slice(0, 10);
      if (start < event.starts_on) break;
      if (eventOccursOn(startOnly, start)) {
        events.push({ ...row, startsToday: offset === 0 });
        break;
      }
    }
  }
  events.sort((a, b) => (a.starts_time ?? "99").localeCompare(b.starts_time ?? "99"));
  const tasks = due?.data ?? [];
  if (events.length + tasks.length > (ctx.responseMode === "voice" ? 3 : 8)) return null;
  const when = day[0].toUpperCase() + day.slice(1);
  const labels = await assignmentLabels(ctx, tasks);
  const spoken: string[] = [];
  const lines = events.map((e) => {
    const time = e.all_day ? "Ganztägig" : e.starts_time && e.startsToday ? `${e.starts_time.slice(0, 5)} Uhr` : null;
    const title = plain(e.title);
    spoken.push(time ? `${title}, ${time === "Ganztägig" ? "ganztägig" : "um " + time}` : title);
    return [time, title].filter(Boolean).join(" · ");
  });
  for (const task of tasks) {
    const responsibility = labels.get(task.id);
    spoken.push(`Noch fällig: ${plain(task.title)}${responsibility ? ", " + plain(responsibility) : ""}`);
    lines.push(`Fällig: ${plain(task.title)}${responsibility ? ` (${plain(responsibility)})` : ""}`);
  }
  if (!lines.length) {
    if (scope === "tasks") return `${when} ist keine offene Aufgabe fällig.`;
    if (scope === "calendar") return `${when} steht kein Termin im Kalender.`;
    return `${when} stehen keine Termine oder offenen Aufgaben mit Frist im Plan.`;
  }
  if (ctx.responseMode === "voice") {
    return `${when}: ${spoken.join(". ")}.`;
  }
  return `${when} im Familienplan\n\n${lines.map((line) => "• " + line).join("\n")}`;
}
