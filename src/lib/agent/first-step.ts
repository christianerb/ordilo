import { cardCopy, fillCopy } from "./card-copy";
import { berlinDay } from "@/lib/berlin-date";
import { singleClockTime } from "./task-clock";
import { displayTitle, taskTools, type TaskReads } from "./tasks";
import type { Context } from "./context";

const clock = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// Show just one item. The time in a title is a hint, never a new deadline.
export async function firstStep(reads: TaskReads, now: Date, language?: string, actor?: string): Promise<{ text: string; refs?: Context }> {
  const copy = async () => (await cardCopy("step", language, actor)).labels;
  const day = berlinDay(now);
  const filter = { from: day, through: day, match: null };
  const page = await taskTools(reads, true).dayTasks(day);
  if (!page) return { text: (await copy()).missing };
  const time = clock.format(now);
  const tasks = page.visible.map((task) => ({
    task,
    title: displayTitle(task.title),
    at: singleClockTime(task.title),
  }));
  const next = tasks
    .filter((item) => item.at && item.at >= time)
    .sort((a, b) => a.at!.localeCompare(b.at!))[0];
  const choice = next ?? tasks.find((item) => !item.at) ?? tasks[0];
  if (!choice) {
    const labels = await copy();
    return { text: page.more ? labels.partial : labels.empty };
  }
  const { task, title, at } = choice;
  const text =
    at && at < time
      ? fillCopy((await copy()).past, { title })
      : title + (/[.!?…]$/u.test(title) ? "" : ".");
  return { text, refs: { visible: [task], more: page.more || tasks.length > 1, filter } };
}
