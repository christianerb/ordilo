import { berlinDay, nextBerlinMidnight, startOfBerlinDay } from "@/lib/berlin-date";
import type { Intent } from "./contracts";

type QuickRequest =
  | { kind: "list"; intent: Intent }
  | { kind: "create" }
  | { kind: "reminder"; at: string; subject: string };

export function quickRequest(raw: string, received: string): QuickRequest | undefined {
  const text = raw.trim().replace(/[,!.?…]\s*(?:vielen dank|danke(?:\s*schön| dir)?)[.!?]*$/iu, "")
    .replace(/[.!?]+$/, "").replace(/^(?:hey )?ordilo,?\s+/i, "").replace(/^bitte /i, "");
  const time = Date.parse(received);
  if (!Number.isFinite(time) || text.length > 200) return;
  const list = /^(?:(?:zeig|zeige|nenn|nenne) mir (?:bitte )?)?(?:(?:die|unsere) )?offene[n]? aufgaben(?: (?:für )?(heute|morgen))?$/i.exec(text);
  if (list) {
    const day = list[1] ? berlinDay(new Date(list[1].toLowerCase() === "morgen" ? nextBerlinMidnight(time) : time)) : null;
    return { kind: "list", intent: { action: "list", match: null, title: null, due: null,
      from: day, through: day, clearDue: false, purpose: "task", tone: day ? "agenda" : "compact" } };
  }
  if (/[.!?;\n]|\b(?:und|auch|noch|außerdem|oder|dann|aber|nicht|statt|lieber|diese|dazu|dafür|davon|recherchiere|suche|plane|kalender|täglich|jeden)\b/iu.test(text)) return;
  const create = /^(?:lege?|erstelle?|trage?|stelle?|mache?|kannst du(?=.*\b(?:anlegen|erstellen|eintragen|einstellen)\b)) (?:mir |bitte |für mich )*(?:eine |neue |eine neue )aufgabe\b/i.test(text)
    || /^aufgabe für (?:heute|morgen)[:,]? .+/i.test(text);
  if (create && !/erinner|weck|benachrichtig/i.test(text)) return { kind: "create" };

  const match = /^erinnere? mich (?:bitte )?(?:in (\d{1,3}|einer) (minuten?|stunden?)|(?:(heute|morgen) )?um ([01]?\d|2[0-3])(?::([0-5]\d)(?: uhr)?| uhr)) (?:bitte )?an ([^,]{2,140})$/i.exec(text);
  if (!match) return;
  const [, amount, unit, day, hour, minute, subject] = match;
  if (/\b(?:aufgabe|termin|heute|morgen|uhr|ihn|sie|es|dich|mich|vorher|später)\b/i.test(subject)) return;
  let at: number;
  if (amount) {
    at = time + (amount.toLowerCase() === "einer" ? 1 : Number(amount)) * (/^stunde/i.test(unit) ? 3600000 : 60000);
  } else {
    const start = day?.toLowerCase() === "morgen" ? nextBerlinMidnight(time) : startOfBerlinDay(time);
    // Leave ambiguous or missing local times on clock-change days to the conversation.
    if (nextBerlinMidnight(start) - start !== 86400000) return;
    at = start + Number(hour) * 3600000 + Number(minute ?? 0) * 60000;
  }
  return { kind: "reminder", at: new Date(at).toISOString(), subject };
}
