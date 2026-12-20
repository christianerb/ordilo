import "server-only";
import {replyStyle} from "./voice";
import type { TaskSummary } from "@ordilo/action-contract";
import { berlinDay } from "@/lib/berlin-date";
import type { Preferences } from "./memory";
import { hasClockTime } from "./task-clock";
import { displayTitle } from "./tasks";

type Preview = {
  action: "tasks.create" | "tasks.update" | "tasks.complete";
  title: string | null;
  due: string | null;
  values: { title?: string; due_date?: string | null; assigned_to?: string | null };
};

function dayLabel(day: string, received: string) {
  const today = berlinDay(new Date(received));
  const diff = (Date.parse(day) - Date.parse(today)) / 86400000;
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("de-DE", { ...options, timeZone: "UTC" }).format(new Date(day));
  const relative = diff === 0 ? "heute" : diff === 1 ? "morgen" : format({ weekday: "long" });
  const date = format({ day: "numeric", month: "long", year: day.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric" });
  return relative + " (" + date + ")";
}

const quote = (title: string) => "„" + displayTitle(title) + "“";

export function proposalText(p: Preview, received: string, assigneeName?: string) {
  const next = p.values.due_date;
  const when = next ? dayLabel(next, received) : null;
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

export function savedText(task: TaskSummary, received: string, preferences: Preferences = {}) {
  const style=replyStyle(preferences);
  const title = quote(task.title);
  if (task.status === "done") return title + " ist abgehakt." +
    (!style.celebrate ? "" : " ✅");
  if (task.status !== "open") return "Alles klar, die Änderung ist gespeichert.";
  if (style.direct) return "Eingetragen. " + title + (task.due_date ? " für "+dayLabel(task.due_date,received) : " ohne Datum")+".";
  if (style.warm && !style.compact) return "Hab ich dir eingetragen. " + title + (task.due_date ? " für "+dayLabel(task.due_date,received) : " ohne Datum")+".";
  if (style.compact) return title + " ist eingetragen" +
    (task.due_date ? " für " + dayLabel(task.due_date, received) : " ohne Datum") + ".";
  return task.due_date
    ? title + " steht jetzt für " + dayLabel(task.due_date, received) + " auf deiner Liste."
    : title + " steht jetzt ohne Datum auf deiner Liste.";
}
