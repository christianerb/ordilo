import type { CalendarDayEntry } from "./availability";
import { singleClockTime } from "./task-clock";
import { displayTitle, taskTools, type TaskReads } from "./tasks";

const cancelled = /\b(?:kein\w*|nicht|abgesagt|entfällt|ausfall|statt|verschoben|abmelden|pause|abgebrochen|abgelaufen|ohne)\b|fällt.*aus|\?/iu;
const equipment = [
  [/\b(?:schwimmen|schwimmkurs|schwimmtraining|schulschwimmen)\b/iu, "Schwimmen", "Badesachen und Schwimmbrille"],
  [/\b(?:fechten|fechttraining)\b/iu, "Fechten", "Fechtausrüstung"],
  [/\b(?:turnen|sportfest|sportunterricht|turnstunde)\b/iu, "Sport", "Sportzeug und Schuhe"],
  [/\b(?:wandertag|wanderung)\b/iu, "Wandern", "Trinkflasche und feste Schuhe"],
] as const;

export function preparation(titles: string[]) {
  for (const [pattern, activity, items] of equipment) {
    const matches = titles.map(displayTitle).filter(title => pattern.test(title));
    if (matches.length && !matches.some(title => cancelled.test(title))) {
      return "Morgen steht " + activity + " an. Schon an " + items + " gedacht?";
    }
  }
  return "";
}

export function collision(at: string, titles: string[], entries: CalendarDayEntry[]) {
  const active = entries.filter(e => !e.allDay && e.start && e.end && e.start <= at && at < e.end);
  const names = [...titles.filter(title => singleClockTime(title) === at), ...active.map(e => e.title)]
    .map(displayTitle).filter(name => name && name !== "Termin" && !cancelled.test(name));
  const distinct = [...new Set(names)];
  return distinct.length >= 2 ? "„" + distinct.slice(0, 2).join("“ und „") + "“" : "";
}

// A single follow-up the morning after the due date. Never alter the numbered task list.
export async function followUp(yesterday: string, reads: TaskReads) {
  const page = await taskTools(reads, true).search({ from: yesterday, through: yesterday, match: null }).catch(() => null);
  const task = page?.visible.find(item => item.due_date === yesterday);
  if (!task) return "";
  return "Von gestern ist „" + displayTitle(task.title) + "“ noch offen. Soll ich beim Planen helfen?";
}

export function handoff(tasks: readonly {id:string; title:string}[], owners: ReadonlyMap<string,string>) {
  const task = tasks.find(t => /\b(?:abholen|abholung|hinbringen|fahrdienst|bringen)\b/iu.test(t.title)
    && !cancelled.test(t.title) && owners.get(t.id)?.trim());
  if (!task) return "";
  return "Für „" + displayTitle(task.title) + "“ ist " + displayTitle(owners.get(task.id)!) +
    " eingetragen. Ist die Übergabe geklärt?";
}

// Suggest only on the third occurrence. A calendar pattern alone never writes memory.
export function weeklyPattern(weeks: CalendarDayEntry[][], weekday: string, known: string[]) {
  if (weeks.length !== 4) return "";
  for (const event of weeks[0]) {
    const title = displayTitle(event.title);
    if (!event.start || event.allDay || cancelled.test(title) ||
        !/^(?:[\p{L}-]+ )?(?:Schwimmen|Turnen|Fechten|Klavier|Judo|Fußball|Geige|Rudern|Tanzen)$/iu.test(title)) continue;
    const matches = weeks.map(entries => entries.filter(e => !e.allDay && e.title === event.title && e.start === event.start).length);
    if (matches.join() !== "1,1,1,0") continue;
    if (known.some(note => note.toLowerCase().includes(title.toLowerCase()))) continue;
    return "„" + title + "“ steht zum dritten Mal in Folge am " + weekday + " um " + event.start +
      " Uhr im Kalender. Ist das regelmäßig? Dann schreib „Merk dir: " + weekday.toLowerCase() + "s um " + event.start + " Uhr " + title + "“.";
  }
  return "";
}
