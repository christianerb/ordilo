import "server-only";
import { berlinDay, nextBerlinMidnight } from "@/lib/berlin-date";
import { displayDate, displayTitle, taskTools, type TaskReads } from "./tasks";

export function briefingDay(text: string, received: string) {
  const request = /^(?:(?:hey )?ordilo,? )?(?:(?:zeig|gib) mir (?:bitte )?(?:den |das |meinen |mein )?)?(tagesüberblick|morgenbriefing|abendbriefing|briefing|was steht (?:bei uns )?(?:heute|morgen) an)(?: für (heute|morgen))?[.!?]*$/iu.exec(text.trim());
  if (!request) return;
  const topic = request[1].toLowerCase();
  if (topic.startsWith("was ") && request[2]) return;
  const tomorrow = request[2] ? request[2].toLowerCase() === "morgen" : topic.endsWith("morgen an") || topic === "abendbriefing";
  const time = Date.parse(received);
  return berlinDay(new Date(tomorrow ? nextBerlinMidnight(time) : time));
}

const weekdays = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"];
export function routinesForDay(notes: string[], day: string) {
  const weekday = weekdays[new Date(day).getUTCDay()];
  return notes.filter(note => {
    const match = /^(?:routine: )?(?:jeden (\p{L}+)|(\p{L}+)s) (?:um )?(?:[01]?\d|2[0-3])(?::[0-5]\d(?: uhr)?| uhr) .+$/iu.exec(note);
    return match && (match[1] ?? match[2]).toLowerCase() === weekday;
  });
}

function clock(value: string) {
  const times = [...value.matchAll(/\b([01]?\d|2[0-3])(?::([0-5]\d)(?:\s*Uhr)?|\s*Uhr)\b/giu)];
  if (times.length === 1) return times[0][1].padStart(2, "0") + ":" + (times[0][2] ?? "00");
}

export async function dailyBriefing(day: string, reads: TaskReads, routines: string[], calendar?: () => Promise<string[]>) {
  const filter = { from: day, through: day, match: null };
  const [tasks, dates] = await Promise.all([
    taskTools(reads, true).search(filter).catch(() => null),
    calendar?.().catch(() => null),
  ]);
  const lines = ["Dein Überblick für den " + displayDate(day)];
  if (!tasks) lines.push("Deine Aufgaben konnte ich gerade nicht prüfen.");
  else if (!tasks.visible.length) lines.push("Für diesen Tag ist keine Aufgabe offen.");
  else {
    lines.push("", "Offene Aufgaben", ...tasks.visible.map((task, i) => (i + 1) + ". " + displayTitle(task.title)));
    if (tasks.more) lines.push("Es gibt noch weitere Aufgaben.");
  }
  if (routines.length) lines.push("", "Deine gemerkten Routinen", ...routines.map(note => "• " + displayTitle(note)));
  lines.push("", dates === undefined ? "Den Kalender habe ich nicht geprüft." :
    dates === null ? "Den Kalender konnte ich gerade nicht lesen." :
    dates.includes(day) ? "Im Familienkalender steht mindestens ein Termin." : "Im Familienkalender steht kein Termin.");
  const times = new Set<string>();
  for (const item of [...(tasks?.visible.map(task => task.title) ?? []), ...routines]) {
    const at = clock(item);
    if (!at) continue;
    if (times.has(at)) {
      lines.push("Um " + at + " Uhr stehen zwei Dinge gleichzeitig an. Passt das für euch?");
      break;
    }
    times.add(at);
  }
  return { text: lines.join("\n"), refs: tasks ? { ...tasks, filter } : undefined };
}
