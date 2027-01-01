import "server-only";
import { z } from "zod";
import type { Intent } from "@/lib/agent/contracts";
import { pointTime } from "@/lib/agent/initiative";
import type { CalendarProposal } from "@/lib/agent/loop";
import { localizedTask, proposalText } from "@/lib/agent/task-copy";
import { digest, seal } from "./config";
import { clean, date, reply, stale, type DialogTurn } from "./dialog-turn";
import type { Inbound, Reply } from "./messages";
import { calendarWrites } from "./permissions";
import { watchesEnabled } from "./reminders";

const preview = z.object({
  action: z.enum(["tasks.create", "tasks.update", "tasks.complete"]),
  values: z.object({
    title: z.string().optional(),
    due_date: z.iso.date().nullish(),
    assigned_to: z.uuid().nullish(),
  }),
  title: z.string().nullable(), due: z.iso.date().nullable(), expires: z.string(),
});
const labels = { "tasks.create": "Anlegen", "tasks.update": "Ändern", "tasks.complete": "Erledigen" };

// Cards that change nothing until someone taps the button.
export function proposals(turn: DialogTurn) {
  const { client, config, job, auth, msg, enabled, conversational, lease, button, getFamily, resolveAssignee } = turn;
  async function prepare(command: Record<string, unknown>) {
    const { data, error } = await client.rpc("wa_prepare", { ...lease, command });
    if (error) throw new Error("Proposal failed");
    if (!data) return stale;
    return renderProposal(data);
  }
  async function renderProposal(data: unknown): Promise<Reply> {
    const p = preview.parse(data);
    // Revisions can retain an assignment even when the patch only changes
    // the date. Resolve from the actual preview on every rendering path.
    let assigneeName: string | undefined;
    if (p.values.assigned_to) {
      const family = await getFamily();
      assigneeName = family?.graph.members.find(m => m.id === p.values.assigned_to)?.name;
      if (!assigneeName?.trim()) return stale;
    }
    const move = enabled && p.action === "tasks.update" && p.values.due_date && !p.values.title && !p.values.assigned_to && p.title;
    const label = move ? "Verschieben" : labels[p.action];
    const lines = [label + "?"];
    if (p.title) lines.push("„" + clean(p.title) + "“" + date(p.due));
    if (p.values.title) lines.push("Titel „" + clean(p.values.title) + "“");
    if (p.values.due_date === null) lines.push("Frist entfernen");
    if (p.values.due_date) lines.push("Fällig am " + p.values.due_date.split("-").reverse().join("."));
    if (assigneeName) lines.push("Zuständig: " + clean(assigneeName));
    const translated = turn.taskAccess && await localizedTask(p, turn.taskAccess.language, auth.actor, assigneeName);
    const text = translated?.text ?? (enabled ? proposalText(p, job.received_at, assigneeName, msg.text) : lines.join("\n"));
    const refs: Reply["refs"] = conversational && p.action === "tasks.create" && p.values.title && !msg.part
      ? { draftTitle: p.values.title, draftLanguage: turn.taskAccess?.language, visible: [], more: false, filter: { match: null, from: null, through: null } }
      : conversational && p.action === "tasks.update" && p.title && p.title.length <= 200
        ? { undo: { ...(p.values.title && { title: p.title }), ...(p.values.due_date !== undefined && { due_date: p.due }) },
          visible: [], more: false, filter: { match: null, from: null, through: null } }
        : undefined;
    const at=p.action==="tasks.create" && p.values.title && p.values.due_date && conversational &&
      !msg.forwarded && !msg.part && !msg.afterFile && !job.research_parent && watchesEnabled(job.binding,msg.to)
      ? pointTime(p.values.title) : undefined;
    const proposedSlot=at && p.values.due_date ? {at,day:p.values.due_date,language:translated?.locale} : undefined;
    return { proposedSlot,...reply(text), refs, expires: p.expires, buttons: [
      { id: button("confirm", job.event_key, translated?.locale), title: translated?.label ?? label },
      { id: button("reject", job.event_key, translated?.locale), title: translated?.cancel ?? "Abbrechen" },
    ] };
  }
  async function offerCalendar(event: CalendarProposal, taskSource?: string, language = msg.partAccess?.language) {
    let responsibleMemberId: string | null = null;
    let responsibleName: string | null = null;
    if (event.assignee?.trim()) {
      const resolved = await resolveAssignee(event.assignee.trim());
      if (resolved === "ambiguous") {
        return reply("Wen genau meinst du? Bitte nenne den vollen Namen aus eurer Familie.");
      }
      if (resolved) {
        responsibleMemberId = resolved.id;
        responsibleName = resolved.name;
      }
    }
    const { proposeCalendarAction } = await import("./calendar-actions");
    return proposeCalendarAction(client, config, job, auth.family, {
      ...event,
      responsibleMemberId,
      responsibleName,
    }, taskSource, { language, actor: auth.actor });
  }
  function splitRequests(requests: Intent[]) {
    return splitMessages(requests.map(part => ({ ...msg, part, partAccess: turn.taskAccess })));
  }
  const partKey = (index: number) => digest(config, "part", job.event_key + ":" + index);
  async function splitMessages(messages: Inbound[]) {
    const parts = messages.map((child, index) => {
      const key = partKey(index);
      return { key, payload: seal(config, "inbox:" + key, child) };
    });
    const split = await client.rpc("wa_split", { ...lease, parts });
    if (split.error || !split.data) throw new Error("Split failed");
    return null;
  }
  const canProposeCalendar = calendarWrites(job.binding, msg.to, auth.scopes) &&
    !job.research_parent && !msg.part && !msg.afterFile;
  function offerAppointment(proposal: CalendarProposal, language = "de") {
    const { task, ...event } = proposal;
    if (!task) return offerCalendar(event, undefined, language);
    if (!canProposeCalendar || msg.forwarded || msg.run || msg.context ||
        event.action !== "create" || event.newDay !== null) return stale;
    // A missing end defaults to one hour. Validate the entire pair before
    // splitting so an impossible appointment cannot leave just the task.
    if (event.start && (event.end ? event.end <= event.start : event.start >= "23:00"))
      return reply("Von wann bis wann geht „" + event.title + "“? Start und Ende müssen am selben Tag liegen.");
    // Use one reservation and two independent signed previews. Leave the
    // appointment last so a short time correction targets the calendar.
    const child = { command: "text" as const, to: msg.to, text: "",
      partAccess: { propose: true, language } };
    return splitMessages([
      { ...child, part: { action: "create", title: task.title, due: task.due,
        clearDue: false, match: null, from: null, through: null, purpose: "task" } },
      { ...child, part: { action: "calendar.create", taskSource: partKey(0), event: {
        ...event, action: "create", newDay: null,
      } } },
    ]);
  }
  return { prepare, renderProposal, offerCalendar, splitRequests, offerAppointment, canProposeCalendar };
}
export type Proposals = ReturnType<typeof proposals>;
