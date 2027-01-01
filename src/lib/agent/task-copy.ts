import "server-only";
import { cardCopy, fillCopy } from "./card-copy";
import {replyStyle} from "./voice";
import type { TaskSummary } from "@ordilo/action-contract";
import { berlinDay, weekdays } from "@/lib/berlin-date";
import type { Preferences } from "./memory";
import { hasClockTime } from "./task-clock";
import { displayTitle } from "./tasks";

type Preview = {
  action: "tasks.create" | "tasks.update" | "tasks.complete";
  title: string | null;
  due: string | null;
  values: { title?: string; due_date?: string | null; assigned_to?: string | null };
};

function dayLabel(day: string, received: string, showWeekday = false) {
  const today = berlinDay(new Date(received));
  const diff = (Date.parse(day) - Date.parse(today)) / 86400000;
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("de-DE", { ...options, timeZone: "UTC" }).format(new Date(day));
  const relative = diff === 0 ? "heute" : diff === 1 ? "morgen" : format({ weekday: "long" });
  // Mirror the granularity of the request, always using the date in the
  // signed preview. A relative label alone makes weekday edits hard to check.
  const weekday = showWeekday && (diff === 0 || diff === 1) ? "long" : undefined;
  const date = format({ weekday, day: "numeric", month: "long", year: day.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric" });
  return relative + " (" + date + ")";
}

const quote = (title: string) => "„" + displayTitle(title) + "“";

// Only a verified pending preview can supply a title. Ground any named
// subject in both texts before showing it. Never extract a count from a date.
export function draftContent(current: string, title: string, subject: string | null, template: string) {
  if (subject !== null) {
    const normalize = (value: string) => value.normalize("NFC").toLowerCase();
    const literal = normalize(subject.trim());
    if (!/[\p{L}\p{N}]/u.test(literal) || !normalize(current).includes(literal) ||
        !normalize(title).includes(literal)) return;
  }
  return fillCopy(template, { value: displayTitle(title) });
}

// Translate the product controls only. Task text, prior dates, assignees
// and actual changes are composed locally from the server's preview.
export async function localizedTask(p: Preview, language: string, actor: string, owner?: string) {
  const { labels: l, locale } = await cardCopy("task", language, actor);
  if (locale === "de") return;
  const format = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC", dateStyle: "long", calendar: "gregory",
  });
  const date = (value: string) => format.format(new Date(value));
  const creating = p.action === "tasks.create";
  const completing = p.action === "tasks.complete";
  const title = creating ? p.values.title : p.title;
  if (!title || (p.values.assigned_to && !owner)) throw Error("Incomplete task preview");
  const lines = [
    creating ? l.addTask : completing ? l.finishTask : l.changeTask,
    quote(title),
  ];
  if (!creating && p.due) lines.push(fillCopy(l.before, { date: date(p.due) }));
  if (!creating && p.values.title) lines.push(fillCopy(l.title, { value: displayTitle(p.values.title) }));
  if (p.values.due_date) lines.push(fillCopy(l.due, { date: date(p.values.due_date) }));
  else if (creating) lines.push(l.undated);
  else if (p.values.due_date === null) lines.push(l.removeDate);
  if (owner) lines.push(fillCopy(l.owner, { name: displayTitle(owner) }));
  else if (p.values.assigned_to === null && !creating) lines.push(l.removeOwner);
  const text = lines.join("\n");
  if (text.length > 1024) return;
  return { locale, text, label: creating ? l.create : completing ? l.done : l.edit, cancel: l.cancel };
}

export function proposalText(p: Preview, received: string, assigneeName?: string, current = "") {
  const next = p.values.due_date;
  const askedByDay = current.toLocaleLowerCase("de").split(/[^\p{L}]+/u).some(word => weekdays.includes(word));
  const when = next ? dayLabel(next, received, askedByDay) : null;
  const owner = assigneeName ? displayTitle(assigneeName) : null;
  if (p.action === "tasks.create") {
    if (!p.values.title) throw new Error("Missing task title");
    const forOwner = owner ? " (für " + owner + ")" : "";
    if (when && hasClockTime(p.values.title)) {
      return quote(p.values.title) + " für " + when + forOwner + ". Passt das so für " + (owner ? "eure" : "deine") + " Liste?";
    }
    if (owner) {
      return "Soll ich " + quote(p.values.title) + (when ? " für " + when : " ohne Datum") + " für " + owner + " auf eure Liste setzen?";
    }
    return "Soll ich dir " + quote(p.values.title) + (when ? " für " + when : " ohne Datum") + " auf die Liste setzen?";
  }
  if (!p.title) throw new Error("Missing task target");
  const task = quote(p.title);
  const old = p.due ? dayLabel(p.due, received) : null;
  if (p.action === "tasks.complete") {
    return "Soll ich " + task + (old ? " für " + old : "") + " abhaken?";
  }
  const changes = [];
  if (p.values.title) changes.push("in " + quote(p.values.title) + " umbenennen");
  if (when) changes.push(old ? "von " + old + " auf " + when + " verschieben" : "für " + when + " einplanen");
  if (next === null) {
    const date = old ? "die Frist für " + old : "das Datum";
    if (!p.values.title && !owner && p.values.assigned_to === undefined) return "Soll ich bei " + task + " " + date + " entfernen?";
    changes.push(date + " entfernen");
  }
  if (owner) changes.push("an " + owner + " übergeben");
  else if (p.values.assigned_to === null) changes.push("die Zuständigkeit entfernen");
  if (!changes.length) throw new Error("Missing task changes");
  return "Soll ich " + task + (old && next === undefined ? " für " + old : "") + " " + changes.join(" und ") + "?";
}

export function savedText(task: TaskSummary, received: string, preferences: Preferences = {}, assignee?: string) {
  const style=replyStyle(preferences);
  const title = quote(task.title);
  if (task.status === "done") return title + " ist abgehakt." +
    (!style.celebrate ? "" : " ✅");
  if (task.status !== "open") return "Alles klar, die Änderung ist gespeichert.";
  if (assignee) return title + (task.due_date ? " für " + dayLabel(task.due_date, received) : " ohne Datum") +
    " ist eingetragen. Zuständig ist " + displayTitle(assignee) + ".";
  if (style.direct) return "Eingetragen. " + title + (task.due_date ? " für "+dayLabel(task.due_date,received) : " ohne Datum")+".";
  if (style.warm && !style.compact) return "Hab ich dir eingetragen. " + title + (task.due_date ? " für "+dayLabel(task.due_date,received) : " ohne Datum")+".";
  if (style.compact) return title + " ist eingetragen" +
    (task.due_date ? " für " + dayLabel(task.due_date, received) : " ohne Datum") + ".";
  return task.due_date
    ? title + " steht jetzt für " + dayLabel(task.due_date, received) + " auf der Liste."
    : title + " steht jetzt ohne Datum auf der Liste.";
}
