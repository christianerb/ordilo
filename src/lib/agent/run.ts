import "server-only";
import { z } from "zod";
import { externalTaskWriteSchema } from "@ordilo/action-contract";
import { taskTools, type TaskReads } from "./tasks";
import { taskHelp, renderList } from "./replies";
import { followUp, hint, type Context } from "./context";
import { taskCapabilities } from "./capabilities";
import { revisionPatch, taskCourtesy, plannedIntent, turnResult, type AgentTurnResult, type Intent, type TaskAccess } from "./contracts";

export type TurnInput = {
  text: string;
  received: string;
  context?: Context;
  quoted?: boolean;
  pendingCount?: number;
  part?: Intent;
  taskAccess?: TaskAccess;
  actor?: string;
  scopes: readonly string[];
};
export type AgentServices = TaskReads & {
  plan: (input: Pick<TurnInput, "text" | "received" | "taskAccess"> & { previous?: ReturnType<typeof hint>; pendingCount: number }) => Promise<unknown>;
  resolveAssignee?: (name: string) => Promise<{ id: string; name: string } | "ambiguous" | null>;
  resolveTaskAssignees?: (taskIds: readonly string[]) => Promise<ReadonlyMap<string, string>>;
};

function taskPatch({ title, due, clearDue }: Intent) {
  return { ...(title !== null && { title }), ...((due !== null || clearDue) && { due_date: due }) };
}

export class PlanningError extends Error {}

export async function runAgentTurn(input: TurnInput, services: AgentServices): Promise<AgentTurnResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = Date.now() + 20_000;
  const check = () => { if (Date.now() >= deadline) throw new PlanningError("Timeout"); };
  try {
    return await Promise.race([processTurn(input, {
      plan: services.plan,
      filterTasks: services.filterTasks,
      resolveAssignee: services.resolveAssignee,
      resolveTaskAssignees: services.resolveTaskAssignees,
      get: args => { check(); return services.get(args); },
      list: args => { check(); return services.list(args); },
    }), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new PlanningError("Timeout")), 20_000);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

async function processTurn(input: TurnInput, services: AgentServices): Promise<AgentTurnResult> {
  const { text, received, part } = input;
  const capabilities = taskCapabilities(input.scopes);
  const refs = capabilities.read ? input.context : undefined;
  const pendingCount = capabilities.create ? Math.min(input.pendingCount ?? 0, 2) : 0;
  if (input.quoted && !refs && !pendingCount) return clarify(missing);
  const previous = hint(refs);
  let requests: Intent[];
  try {
    const plan = part ? [part] : await services.plan({ text, received, previous, pendingCount, taskAccess: input.taskAccess });
    if (!Array.isArray(plan)) return reply(taskCourtesy.parse(plan).text);
    requests = z.array(plannedIntent).parse(plan);
  } catch {
    throw new PlanningError("Invalid task plan");
  }
  if (!requests.length || requests.length > 5) {
    return { kind: "unsupported", text: "Bitte schick höchstens fünf Wünsche auf einmal." };
  }
  const substantive = requests.filter(r => r.purpose !== "thanks" && r.purpose !== "hello");
  // Accept older sealed task plans, but never interpret a salutation as an operation.
  if (!substantive.length) return clarify(taskHelp.unsupported);
  requests = substantive;
  // A read handoff cannot mint a proposal, a revision, or a child job
  // with a broader scope. Check the resolved intent again after selection.
  const readOnly = input.taskAccess?.propose === false;
  const read = (intent: Intent) =>
    (intent.action === "list" || intent.action === "clarify") &&
    intent.purpose !== "revision" && intent.purpose !== "clock";
  const clarifyAction = () => clarify("Was genau möchtest du zur Aufgabenliste wissen?");
  if (readOnly && (!requests.every(read) ||
      (requests.length > 1 && requests.some(r => r.action !== "list")))) return clarifyAction();
  if (requests.some(r => r.purpose === "revision")) {
    if (!pendingCount) return clarify("Ich finde keinen passenden offenen Vorschlag. Was möchtest du ändern?");
    if (pendingCount > 1) return clarify("Ich habe mehrere Vorschläge offen. Antworte bitte direkt auf den, den du ändern möchtest.");
    const [r] = requests;
    if (part || requests.length !== 1 || r.action !== "update" || r.match || r.from || r.through ||
        r.position != null || r.inherit || (r.clearDue && r.due !== null)) {
      return clarify("Was genau soll ich am Vorschlag ändern? Nenn mir bitte nur den neuen Titel oder das Datum.");
    }
    const patch = revisionPatch.safeParse(taskPatch(r));
    return patch.success ? { kind: "revise", patch: patch.data } : clarify("Welcher Titel oder welches Datum passt besser?");
  }
  if (input.quoted && !refs) return clarify("Was soll ich an diesem Vorschlag ändern?");
  if (requests.length > 1) return turnResult.parse({ kind: "split", requests });
  const intent = requests[0];
  if (intent.subset && intent.action === "list" && refs && (refs.more || refs.countedTasks === 0)) {
    const { cardCopy } = await import("./card-copy");
    const { labels } = await cardCopy("task", input.taskAccess?.language, input.actor);
    return refs.more ? clarify(labels.partialSelection) : { ...reply(labels.emptySelection), refs };
  }
  if (intent.purpose === "priority") {
    return turnResult.parse({ ...clarify(taskHelp.priority), refs: refs && { ...refs, question: "priority" } });
  }
  const next = followUp(intent, refs, !!input.quoted);
  if (!next) return clarify(missing);
  if (readOnly && !read(next.intent)) return clarifyAction();
  const previousIds = refs?.selectedTaskIds ?? refs?.visible.map(task => task.id);
  const selection = intent.subset && previousIds?.length
    ? new Set(previousIds) : undefined;
  // Keep the title predicates server-side, including when a prior count had no visible IDs.
  const keepTitles = intent.subset || (intent.inherit && intent.match == null);
  const priorMatches = keepTitles && refs
    ? [...new Set([...(refs.filter.priorMatches ?? []), refs.filter.match])]
      .filter((term): term is string => !!term && term !== next.intent.match)
    : [];
  if (priorMatches.length > 8) return clarify(missing);
  return turnResult.parse(await resolve(next.intent, capabilities, services, received, next.target, selection, priorMatches));
}

const missing = "Welche Aufgabe meinst du? Bitte nenne den Titel oder frag noch einmal nach der Liste.";
const clarify = (text: string) => ({ kind: "clarify" as const, text });
const reply = (text: string) => ({ kind: "answer" as const, text });

async function resolve(intent: Intent, capabilities: ReturnType<typeof taskCapabilities>, services: AgentServices, received: string, target?: Context["visible"][number], selection?: ReadonlySet<string>, priorMatches: string[] = []) {
  if (intent.purpose === "revision" || intent.purpose === "thanks" || intent.purpose === "hello") return clarify(missing);
  if (intent.purpose && intent.purpose !== "task") return reply(taskHelp[intent.purpose]);
  const { action, match, due, from, through, clearDue } = intent;
  if (clearDue && (due !== null || action !== "update")) return clarify("Welche Frist möchtest du entfernen?");
  if (action === "clarify") return clarify("Welche Aufgabe meinst du und was soll ich damit machen?");
  if (action !== "create" && !capabilities.read) return reply("Bitte erlaube in Ordilo das Lesen von Aufgaben.");
  if (action !== "list" && !capabilities[action]) return reply("Bitte erlaube in Ordilo zuerst Vorschläge für Aufgaben.");
  let id: string | undefined;
  if (intent.tone === "count" && (action !== "list" || target)) return clarify(missing);
  if (intent.dueFilter === "undated" && (from || through)) return clarify(missing);
  if ((intent.ownership || intent.dueFilter) && (action !== "list" || target)) return clarify(missing);
  if (target) {
    const current = await taskTools(services, capabilities.read).current(target);
    if (!current) return clarify("Die Aufgabe hat sich geändert oder ist nicht mehr offen. Soll ich die Liste neu laden?");
    if (action === "list") {
      const refs = { visible: [current], more: false, filter: { match: null, from: null, through: null } };
      const assignees = services.resolveTaskAssignees
        ? await services.resolveTaskAssignees([current.id]).catch(() => new Map<string, string>())
        : undefined;
      return { ...reply(renderList(refs, received, intent.tone, assignees)), refs };
    }
    id = current.id;
  } else if (action !== "create") {
    if (action !== "list" && !match?.trim()) return clarify("Wie heißt die Aufgabe?");
    const tools = taskTools(services, capabilities.read, selection);
    const filter = { match, from, through, ...(priorMatches.length ? { priorMatches } : {}), ...(intent.dueFilter && { dueFilter: intent.dueFilter }), ...(action === "list" && intent.ownership && { ownership: intent.ownership }) };
    if (intent.tone === "count") {
      const count = await tools.count(filter);
      if (!count || (count.more && !count.total)) return reply("Ich konnte nicht alle Aufgaben prüfen. Bitte grenze die Suche ein.");
      const text = "Offene Aufgaben in dieser Auswahl: " + (count.more ? "mindestens " : "") + count.total + ".";
      if (selection && count.ids && !count.more) return { ...reply(text), refs: {
        countedTasks: count.total, selectedTaskIds: count.ids, visible: [], more: false, filter,
      } };
      return { ...reply(text), refs: { countedTasks: count.total, visible: [], more: count.more, filter } };
    }
    const result = await tools.search(filter, action !== "list");
    if (!result) return reply("Ich konnte die Aufgaben nicht lesen. Bitte prüfe die Verbindung und das Datum.");
    const refs = { ...result, filter };
    const assignees = result.visible.length && services.resolveTaskAssignees
      ? await services.resolveTaskAssignees(result.visible.map(t => t.id)).catch(() => new Map<string, string>())
      : undefined;
    const list = renderList(refs, received, intent.tone, assignees);
    if (action === "list") return { ...reply(list), refs: !result.visible.length && !result.more
      ? { ...refs, countedTasks: 0 } : refs };
    if (result.visible.length !== 1 || result.more) {
      return { ...clarify(["Welche Aufgabe meinst du? Nenne bitte den genauen Titel oder das bisherige Datum.", list].join("\n")),
        refs: { ...refs, question: "select", pending: intent } };
    }
    const selected = await tools.current(result.visible[0]);
    if (!selected) return clarify("Bitte prüfe die Aufgabe noch einmal. Sie könnte sich geändert haben.");
    id = selected.id;
  }
  const values: { title?: string; due_date?: string | null; assigned_to?: string | null } = taskPatch(intent);
  if (action !== "complete" && intent.assignee?.trim() && services.resolveAssignee) {
    const resolved = await services.resolveAssignee(intent.assignee.trim());
    if (resolved === "ambiguous") {
      return clarify("Wen genau meinst du? Bitte nenne den vollen Namen aus eurer Familie.");
    }
    if (resolved) {
      values.assigned_to = resolved.id;
    } else if (action === "update" && !Object.keys(values).length) {
      return clarify("Ich finde niemanden mit diesem Namen in eurer Familie. Wer soll die Aufgabe übernehmen?");
    }
  }
  const command = externalTaskWriteSchema.safeParse({
    action: "tasks." + action, ...(id && { id }), ...(action !== "complete" && { values }),
  });
  return command.success ? { kind: "propose", command: command.data } : clarify("Welchen Titel oder welches Datum soll ich verwenden?");
}
