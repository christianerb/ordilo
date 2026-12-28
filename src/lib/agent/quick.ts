import { berlinDay, nextBerlinMidnight, startOfBerlinDay, weekdays } from "@/lib/berlin-date";
import type { Intent } from "./contracts";

type QuickRequest =
  | { kind: "direct"; intent: Intent }
  | { kind: "planCreate" }
  | { kind: "reminder"; at: string; subject: string };

function taskDay(time: number, day: string) {
  const lower = day.toLowerCase();
  if (lower === "übermorgen") return berlinDay(new Date(nextBerlinMidnight(nextBerlinMidnight(time))));
  return berlinDay(new Date(lower === "morgen" ? nextBerlinMidnight(time) : time));
}

const durations = new Map([
  ["einer", 1], ["zwei", 2], ["drei", 3], ["vier", 4], ["fünf", 5], ["sechs", 6],
  ["sieben", 7], ["acht", 8], ["neun", 9], ["zehn", 10], ["fünfzehn", 15],
  ["zwanzig", 20], ["dreißig", 30], ["vierzig", 40], ["fünfundvierzig", 45], ["sechzig", 60],
]);

// Normalize only the request prefix. A title can itself contain a name or number.
function spokenRequest(raw: string) {
  return raw.trim().replace(/[,!.?…]\s*(?:vielen dank|danke(?:\s*schön| dir)?)[.!?]*$/iu, "")
    .replace(/[.!?]+$/, "").replace(/^(?:(?:hey|hallo|hi|moin)[ ,]+)?ordilo[ ,]+/i, "").replace(/^bitte /i, "")
    .replace(/^(?:lege?|erstelle?) (?:mir )?(?:bitte )?eine (?:neue )?aufgabe für (heute|morgen)(?: an)?[:,] /i, "Aufgabe für $1, ")
    .replace(/^(erinnere? mich (?:bitte )?in )einer halben stunde(?= )/iu, "$130 minuten")
    .replace(/^(erinnere? mich (?:bitte )?in )einer viertelstunde(?= )/iu, "$115 minuten")
    .replace(/^(erinnere? mich (?:bitte )?in )(\p{L}+)(?= (?:minuten?|stunden?) )/iu,
      (original, prefix: string, word: string) => {
        const amount = durations.get(word.toLowerCase());
        return amount ? prefix + amount : original;
      });
}

export function quickRequest(raw: string, received: string): QuickRequest | undefined {
  const text = spokenRequest(raw);
  const time = Date.parse(received);
  if (!Number.isFinite(time) || text.length > 200) return;
  const request = /^kannst du mir (?:bitte )?(.+) (?:zeigen|nennen)$/i.exec(text);
  const subjectText = request?.[1] ?? text.replace(/^(?:zeige?|nenne?) mir (?:bitte )?/i, "");
  const list = /^(?:(?:die|unsere) )?offenen? aufgaben(?: (?:für )?(heute|morgen|übermorgen))?$/iu.exec(subjectText);
  if (list) {
    const day = list[1] ? taskDay(time, list[1]) : null;
    return { kind: "direct", intent: { action: "list", match: null, title: null, due: null,
      from: day, through: day, clearDue: false, purpose: "task", tone: day ? "agenda" : "compact" } };
  }
  if (/[.!?;\n]|\b(?:und|auch|noch|außerdem|oder|dann|aber|nicht|statt|lieber|diese|dazu|dafür|davon|recherchiere|suche|plane|kalender|täglich|jeden)\b/iu.test(text)) return;
  // Recognize a single spoken task with a named person. Ambiguous clauses
  // stay with the planner. The normal signed preview is still mandatory.
  const sentence = /^kannst du (?:mir )?(?:bitte )?eine aufgabe (?:für mich )?(?:einstellen|anlegen|erstellen|eintragen),? dass ich (?:(heute|morgen) )?([\p{L}-]{2,40}) (?:(heute|morgen) )?um ((?:[01]?\d|2[0-3])(?::[0-5]\d)? Uhr) (hole|abhole|anrufe|abholen soll|anrufen soll)$/iu.exec(text);
  const named = /^aufgabe für (heute|morgen)[:,]? ([\p{L}-]{2,40}) um ((?:[01]?\d|2[0-3])(?::[0-5]\d)? Uhr) (abholen|holen|anrufen)$/iu.exec(text);
  const who = sentence?.[2] ?? named?.[2];
  const taskDate = sentence?.[1] ?? sentence?.[3] ?? named?.[1];
  if (who && taskDate && !(sentence?.[1] && sentence[3]) && /^\p{Lu}[\p{L}-]+$/u.test(who) &&
      !/^(?:morgen|heute|gestern|übermorgen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|niemand|nichts|keine?|mich|dich|ihn|sie|es|jemanden|alle|dort|hier|termin|aufgabe)$/iu.test(who)) {
    const clock = sentence?.[4] ?? named![3];
    const action = (sentence?.[5] ?? named![4]).toLowerCase().replace(/ soll$/u,"").replace(/e$/u,"en");
    return { kind: "direct", intent: { action: "create", title: who+" um "+clock+" "+action,
      due: taskDay(time,taskDate), match: null, from: null, through: null, clearDue: false, purpose: "task" } };
  }
  // A dated title is already a complete proposal. Keep its time and wording verbatim.
  const dated = /^aufgabe für (heute|morgen)[:,]? ((?:um (?:[01]?\d|2[0-3])(?::[0-5]\d(?: uhr)?| uhr) )?[\p{L} -]{3,120})$/iu.exec(text);
  if (dated && !/erinner|weck|benachrichtig|verschieb|lösch|erledig|änder|(?:^| )(?:heute|morgen|übermorgen|gestern|davon|daraus|uhrzeit|keine|abbrechen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)(?: |$)/iu.test(dated[2])
      && /(?:^| )(?:holen|abholen|bringen|anrufen|einkaufen|kaufen|buchen|bezahlen|überweisen|packen|erstellen|schreiben|lesen|waschen|putzen|aufräumen|gießen|prüfen|senden|abgeben|ausfüllen)$/iu.test(dated[2])) {
    return { kind: "direct", intent: { action: "create", title: dated[2], due: taskDay(time, dated[1]),
      match: null, from: null, through: null, clearDue: false, purpose: "task" } };
  }
  const create = /^(?:lege?|erstelle?|trage?|stelle?|mache?|kannst du(?=.*\b(?:anlegen|erstellen|eintragen|einstellen)\b)) (?:mir |bitte |für mich )*(?:eine |neue |eine neue )aufgabe\b/i.test(text)
    || /^aufgabe für (?:heute|morgen)[:,]? .+/i.test(text);
  if (create && !/erinner|weck|benachrichtig/i.test(text)) return { kind: "planCreate" };

  const match = /^erinnere? mich (?:bitte )?(?:in (\d{1,3}) (minuten?|stunden?)|(?:(heute|morgen) )?um ([01]?\d|2[0-3])(?::([0-5]\d)(?: uhr)?| uhr)) (?:bitte )?an ([^,]{2,140})$/i.exec(text);
  if (!match) return;
  const [, amount, unit, day, hour, minute, subject] = match;
  if (/\b(?:aufgabe|termin|heute|morgen|uhr|ihn|sie|es|dich|mich|vorher|später)\b/i.test(subject)) return;
  const at = reminderTime(time, amount, unit, day, hour, minute);
  if (at) return { kind: "reminder", at, subject };
}

export function reminderTime(time: number, amount?: string, unit?: string, day?: string, hour?: string, minute?: string) {
  let at: number;
  if (amount && unit) {
    at = time + Number(amount) * (/^stunde/i.test(unit) ? 3600000 : 60000);
  } else {
    const start = day?.toLowerCase() === "morgen" ? nextBerlinMidnight(time) : startOfBerlinDay(time);
    // Leave ambiguous or missing local times on clock-change days to the conversation.
    if (nextBerlinMidnight(start) - start !== 86400000) return;
    at = start + Number(hour) * 3600000 + Number(minute ?? 0) * 60000;
  }
  if (Number.isFinite(at)) return new Date(at).toISOString();
}

// An explicit correction to a live draft. Never turn a bare day into a proposal.
export function draftDay(text: string, received: string) {
  const match = /^(?:(?:nee?|nein|doch|korrektur)[, ]+)?(mach daraus (?:bitte )?|lieber |doch |verschieb(?:e)? (?:das |es )?(?:bitte )?auf )?(heute|morgen|übermorgen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)( passt besser| ist besser)?[.!]*$/iu.exec(text.trim());
  if (!match || (!match[1] && !match[3])) return;
  const time = Date.parse(received);
  if (!Number.isFinite(time)) return;
  const name = match[2].toLowerCase();
  const weekday = weekdays.indexOf(name);
  if (weekday < 0) return taskDay(time, name);
  return nextWeekday(weekday, time);
}

export function nextWeekday(weekday: number, time: number, extraWeeks = 0) {
  const day = new Date(berlinDay(new Date(time)));
  day.setUTCDate(day.getUTCDate() + ((weekday - day.getUTCDay() + 7) % 7 || 7) + 7 * extraWeeks);
  return day.toISOString().slice(0,10);
}
