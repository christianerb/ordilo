import "server-only";
import { dayCalendarSlots } from "@/lib/agent/availability";
import { calendarReadEnabled } from "@/lib/agent/capabilities";
import { safe } from "@/lib/agent/episodes";
import type { InitiativeFact } from "@/lib/agent/initiative-decision";
import { shiftDay, type AdvisorSettings } from "@/lib/agent/initiative-preferences";
import { taskTools } from "@/lib/agent/tasks";
import { channelTaskReads } from "@/lib/channels/tasks";
import type { Client } from "./preferences";
import { archiveEnabled, configuredArchiveIds } from "./selected-archive";

export type SourceIdentity = { binding: string; actor_id: string; family_id: string; subject_digest: string };
export type RecordFact = { key: string; fact: InitiativeFact };

function sourceTimeout(signal: AbortSignal) {
  return AbortSignal.any([signal, AbortSignal.timeout(1800)]);
}

async function taskFacts(client: Client, row: SourceIdentity, day: string, signal: AbortSignal) {
  const reads = channelTaskReads(client, { provider: "whatsapp", binding: row.binding, digest: row.subject_digest }, signal);
  const from = shiftDay(day, -1), through = shiftDay(day, 1);
  const page = await taskTools(reads, true).search({ from, through, match: null });
  signal.throwIfAborted();
  if (!page) throw Error("Task source unavailable");
  const tasks = page.visible.filter(t => t.due_date && t.due_date >= from && t.due_date <= through && safe(t.title));
  if (!tasks.length) return [];
  // Only enrich records visible through the live channel grant. Never send names or IDs as metadata.
  const [owners, mine] = await Promise.all([
    client.from("tasks").select("id,assigned_to,action_version,document_id").eq("family_id", row.family_id)
      .eq("status", "open").in("id", tasks.map(t => t.id)).abortSignal(sourceTimeout(signal)),
    client.from("family_members").select("id").eq("family_id", row.family_id).eq("linked_user_id", row.actor_id)
      .abortSignal(sourceTimeout(signal)),
  ]);
  if (owners.error || mine.error || !owners.data || !mine.data) throw Error("Task ownership unavailable");
  const ids = new Set(mine.data.map(member => member.id));
  const byId = new Map(owners.data.map(record => [record.id, record]));
  return tasks.flatMap(task => {
    const owner = byId.get(task.id);
    if (!owner || !task.due_date) return [];
    const role = !owner.assigned_to ? "unassigned" : ids.has(owner.assigned_to) ? "recipient" : "another person";
    return [{ key: task.id + ":" + owner.action_version, document: owner.document_id,
      fact: { source: "task" as const, day: task.due_date, detail: "Open, assigned to " + role + ". Title: " + task.title } }];
  });
}

async function documentFacts(client: Client, row: SourceIdentity, tasks: Awaited<ReturnType<typeof taskFacts>>, signal: AbortSignal) {
  const selected = configuredArchiveIds();
  if (!archiveEnabled(row.binding) || !selected.valid || !selected.restricted) return [];
  // No OCR, corrections, summaries, secrets, addresses, or inferred deadlines.
  const { data, error } = await client.from("documents").select("id,title,confirmed_at")
    .eq("family_id", row.family_id).in("id", selected.ids).eq("status", "confirmed")
    .neq("document_type", "credentials").is("secret", null).not("confirmed_at", "is", null)
    .order("confirmed_at", { ascending: false }).order("id").limit(4).abortSignal(sourceTimeout(signal));
  if (error || !data) throw Error("Document source unavailable");
  return data.flatMap(doc => {
    if (!doc.title || !doc.confirmed_at || !safe(doc.title)) return [];
    const linked = tasks.filter(task => task.document === doc.id);
    const date = linked.length === 1 ? linked[0].fact.day : undefined;
    return [{ key: doc.id + ":" + doc.confirmed_at, fact: { source: "document" as const, day: date,
      detail: "Confirmed on " + doc.confirmed_at.slice(0, 10) + ". " +
        (date ? "Day is the linked task's due date. " : "") + "Title: " + doc.title } }];
  });
}

async function calendarFacts(client: Client, row: SourceIdentity, day: string, signal: AbortSignal) {
  if (!calendarReadEnabled(row.binding)) return [];
  return Promise.all([day, shiftDay(day, 1)].map(async date => {
    const slots = await dayCalendarSlots(client, row.family_id, date, signal);
    const intervals = slots.busyIntervals.slice(0, 12).map(slot => slot.start + "–" + slot.end);
    if (slots.hasAllDay) intervals.push("unspecified or all day");
    return intervals.length ? [{ key: date, fact: { source: "calendar" as const, day: date,
      detail: "Family busy times, participants unknown: " + intervals.join(", ") } }] : [];
  })).then(pages => pages.flat());
}

export async function collectRecords(client: Client, row: SourceIdentity, settings: AdvisorSettings,
  day: string, signal: AbortSignal): Promise<RecordFact[]> {
  signal.throwIfAborted();
  const items = settings.items.filter(item => item.review <= day && item.expires >= day && safe(item.subject))
    .map(item => ({ key: item.review, fact: { source: item.kind, detail: item.subject } }));
  const [tasks, calendar] = await Promise.all([
    settings.tasks ? taskFacts(client, row, day, signal) : [],
    settings.calendar ? calendarFacts(client, row, day, signal) : [],
  ]);
  signal.throwIfAborted();
  const documents = settings.documents ? await documentFacts(client, row, tasks, signal) : [];
  return [...items, ...tasks.map(({ key, fact }) => ({ key, fact })), ...calendar, ...documents];
}
