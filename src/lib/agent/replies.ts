import { socialReply, socialTurn } from "./voice";
import { berlinDay } from "@/lib/berlin-date";
import { displayTitle, displayDate } from "./tasks";
import type { Intent, references } from "./contracts";
import type { z } from "zod";

export const smallTalk = {
  thanks: socialReply("thanks"),
  hello: socialReply("hello"),
  priority: "Ich weiß nicht, welche Fristen fest sind. Was würdest du gern verschieben?",
  why: "Ich sehe Titel, Status und Datum. Warum die Aufgabe eingetragen wurde, weiß ich nicht.",
  clock: "Meinst du eine Aufgabe mit Uhrzeit im Titel oder eine eigene Erinnerung?",
  unsupported: "Hier kann ich dir bei offenen Aufgaben helfen. Was möchtest du dazu wissen?",
};

// Skip the conversational handoff only for an explicit, timed task request.
export function timedTaskRequest(text: string) {
  return /\baufgabe\b/iu.test(text) &&
    /\b(?:anlegen|erstellen|eintragen|einstellen|hinzufügen|notieren|leg[e]?|erstell[e]?|trag[e]?|stell[e]?|mach[e]?)\b/iu.test(text) &&
    /\buhr\b|\b\d{1,2}:\d{2}\b/iu.test(text) &&
    !/erinner|weck|benachrichtig|kalender|termin|recherch|suche? im (?:web|internet)/iu.test(text);
}

function clockTimes(text: string) {
  return Array.from(text.matchAll(/\b([01]?\d|2[0-3])(?::([0-5]\d)(?:\s*Uhr)?|\s*Uhr)\b/giu),
    match => Number(match[1]) * 60 + Number(match[2] ?? 0));
}

export function missingTaskTime(text: string, title: string) {
  const requested = clockTimes(text);
  if (!requested.length || !/\baufgabe\b/iu.test(text)) return false;
  const proposed = clockTimes(title);
  return requested.length !== proposed.length || requested.some((time, index) => time !== proposed[index]);
}

export function directReply(text: string) {
  const social = socialTurn(text);
  if (social) return socialReply(social);
  if (!/(?:\b(?:und|auch|außerdem|sowie|dann)\b|[,;.!?\n])\s*\S/iu.test(text) &&
    /erinner|weck|benachrichtig/i.test(text) &&
    /\b(uhr|mittags|abends|morgens)\b|\d+:\d\d|\bum\s+(?:\d|halb|viertel|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf)/i.test(text)) return smallTalk.clock;
}

export function renderList(
  refs: z.infer<typeof references>,
  received: string,
  tone: Intent["tone"],
  assignees?: ReadonlyMap<string, string>,
) {
  const { visible, filter, more } = refs;
  const today = berlinDay(new Date(received));
  const next = new Date(today);
  next.setUTCDate(next.getUTCDate() + 1);
  const day = filter.from && filter.from === filter.through ? filter.from : null;
  const when = day === today ? "Heute" : day === next.toISOString().slice(0, 10) ? "Morgen" :
    day ? "Am " + displayDate(day) : "";
  const ownerScope = filter.ownership === "mine" ? "für dich" :
    filter.ownership === "unassigned" ? "ohne Zuständigkeit" : null;
  const dateScope = filter.dueFilter === "undated" ? "ohne Datum" : filter.dueFilter === "dated" ? "mit Datum" : null;
  const scope = [ownerScope, dateScope].filter(Boolean).join(" ");
  if (!scope && visible.length === 1 && !more && when) {
    const owner = assignees?.get(visible[0].id);
    return when + " steht „" + displayTitle(visible[0].title) + "“" +
      (owner ? " (" + displayTitle(owner) + ")" : "") + " auf deiner Liste.";
  }
  const lines = visible.map((task, index) => {
    const owner = assignees?.get(task.id);
    return (index + 1) + ". " + displayTitle(task.title) +
      (task.due_date && task.due_date !== day ? " · " + displayDate(task.due_date) : "") +
      (owner ? " · " + displayTitle(owner) : "");
  });
  if (more) lines.push("Es gibt weitere Aufgaben. Für welchen Zeitraum soll ich nachsehen?");
  if (scope) {
    if (!lines.length) return (when || "Dazu") + " finde ich keine offenen Aufgaben " + scope + ".";
    return [(when ? when + " · " : "") + "Offene Aufgaben " + scope, ...lines].join("\n");
  }
  if (!lines.length) return when && !filter.match ? when + " ist nichts offen." : "Dazu finde ich keine offenen Aufgaben.";
  if (when) lines.unshift(when + " " + (more || filter.match ? "habe ich das für dich gefunden" :
    visible.length === 1 ? "steht eine Aufgabe an" : "stehen " + visible.length + " Aufgaben an") + ":");
  else if (tone === "agenda") lines.unshift("Das steht noch an:");
  return lines.join("\n");
}
