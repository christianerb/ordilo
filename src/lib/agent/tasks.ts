import "server-only";
import { z } from "zod";
import { taskSummarySchema, type TaskSummary } from "@ordilo/action-contract";
import { taskReads } from "@/lib/actions/registry";
import type { Intent } from "./contracts";

type TaskFilter = Pick<Intent, "from" | "through" | "match" | "ownership" | "dueFilter"> & { priorMatches?: string[] };
export type TaskReads = {
  filterTasks?: (ids: string[], ownership: "mine" | "unassigned") => Promise<ReadonlySet<string> | null>;
  list: (input: z.output<typeof taskReads["tasks.list"]["input"]>) => Promise<unknown>;
  get: (input: { id: string }) => Promise<unknown>;
};

const page = z.object({
  tasks: taskSummarySchema.array().max(100),
  nextOffset: z.number().int().positive().nullable(),
});
const normalize = (value: string) => value.normalize("NFC").trim().toLocaleLowerCase("de");
export const displayTitle = (title: string) =>
  title.replace(/[\s\u202a-\u202e\u2066-\u2069]+/gu, " ").trim().slice(0, 200);
export const displayDate = (day: string) => day.split("-").reverse().join(".");

// The caller supplies only already-authorized reads. No model-generated ID is accepted.
export function taskTools(reads: TaskReads, allowed: boolean, selection?: ReadonlySet<string>) {
  let remaining = 3;
  async function scan(filter: TaskFilter, reserveGet = false, limit=8) {
    const matches: TaskSummary[] = [];
    let offset = 0;
    while (allowed && remaining > 0) {
      const query = taskReads["tasks.list"].input.safeParse({ status: "open", limit: 100, offset,
        from: filter.from ?? undefined, through: filter.through ?? undefined });
      if (!query.success) return null;
      remaining--;
      const result = page.safeParse(await reads.list(query.data));
      if (!result.success) return null;
      const scope = filter.ownership;
      const restricted = scope === "mine" || scope === "unassigned";
      const included = restricted && result.data.tasks.length
        ? await reads.filterTasks?.(result.data.tasks.map(task => task.id), scope).catch(() => null)
        : undefined;
      if (restricted && result.data.tasks.length && !included) return null;
      for (const task of result.data.tasks) {
        if (selection && !selection.has(task.id)) continue;
        if (filter.priorMatches?.some(term => !normalize(task.title).includes(normalize(term)))) continue;
        if (filter.dueFilter === "undated" && task.due_date !== null) continue;
        if (filter.dueFilter === "dated" && !task.due_date) continue;
        if (included && !included.has(task.id)) continue;
        if (task.status !== "open" || (filter.match && !normalize(task.title).includes(normalize(filter.match)))) continue;
        matches.push(task);
      }
      const next = result.data.nextOffset;
      if (next === null || matches.length > limit || remaining === (reserveGet ? 1 : 0)) {
        return { visible: matches.slice(0, limit), more: next !== null || matches.length > limit };
      }
      if (next !== offset + query.data.limit) return null;
      offset = next;
    }
    return null;
  }

  async function current(previous: TaskSummary) {
    if (!allowed || remaining === 0) return null;
    remaining--;
    const result = z.object({ task: taskSummarySchema }).safeParse(await reads.get({ id: previous.id }));
    const task = result.data?.task;
    return task?.status === "open" && task.id === previous.id && task.title === previous.title &&
      task.due_date === previous.due_date ? task : null;
  }
  function search(filter: TaskFilter,reserveGet=false) {
    return scan(filter,reserveGet);
  }
  async function dayTasks(day:string) {
    const page=await scan({from:day,through:day,match:null},false,300);
    return page && { visible: page.visible.filter(task=>task.due_date===day), more: page.more };
  }
  async function dayTitles(day:string) {
    return (await dayTasks(day))?.visible.map(task=>task.title);
  }
  async function count(filter: TaskFilter) {
    const page = await scan(filter, false, 300);
    return page && { total: page.visible.length, more: page.more, ids: selection ? page.visible.map(t => t.id) : undefined };
  }
  return { search, current, dayTasks, dayTitles, count };
}
