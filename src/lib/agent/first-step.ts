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

export function stepRequest(text: string) {
  const value = text
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/u, "");
  if (
    /^(?:welche aufgabe soll ich (?:heute )?(?:zuerst|als erstes) machen|was ist (?:heute )?bei meinen aufgaben (?:heute )?(?:zuerst|als erstes) dran)$/u.test(
      value,
    )
  )
    return "today";
  if (
    /^(?:ja|ok(?:ay)?|gerne?|mach mal|ja,? (?:gerne?|bitte|mach mal)|(?:bitte )?nur (?:den ersten schritt|eine sache)(?: bitte)?)$/u.test(
      value,
    )
  )
    return "accept";
  if (
    /^(?:nein|nee?|lieber nicht|nein,? danke|jetzt nicht|ich wollte das (?:einfach |nur )?(?:kurz )?loswerden)$/u.test(
      value,
    )
  )
    return "decline";
}

// Show just one item. The time in a title is a hint, never a new deadline.
export async function firstStep(reads: TaskReads, now: Date): Promise<{ text: string; refs?: Context }> {
  const day = berlinDay(now);
  const filter = { from: day, through: day, match: null };
  const page = await taskTools(reads, true).dayTasks(day);
  if (!page) return { text: "Ich komme gerade nicht an deine Aufgaben ran." };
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
  if (!choice)
    return {
      text: page.more
        ? "Ich konnte deine Aufgaben gerade nicht alle lesen."
        : "Für heute steht nichts mehr auf der Aufgabenliste.",
    };
  const { task, title, at } = choice;
  const text =
    at && at < time
      ? "„" + title + "“ steht noch auf der Liste. Die Uhrzeit ist schon vorbei."
      : title + (/[.!?…]$/u.test(title) ? "" : ".");
  return { text, refs: { visible: [task], more: page.more || tasks.length > 1, filter } };
}
