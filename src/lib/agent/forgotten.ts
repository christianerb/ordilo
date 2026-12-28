import { displayDate, displayTitle, taskTools, type TaskReads } from "./tasks";
import type { Memory } from "./memory";

export function caseReview(memory: Memory, today: string) {
  const cases = (memory.cases?.entries ?? []).filter(i => !i.closed && (!i.review || i.review <= today));
  const groups = [
    { label: "Zeit zum Nachfragen", items: cases.filter(i => i.review).sort((a,b) => a.review!.localeCompare(b.review!)) },
    { label: "Noch offen", items: cases.filter(i => !i.review) },
  ];
  return groups.flatMap(({ label, items }) => {
    if (!items.length) return [];
    const lines = items.slice(0, 3).map(item => {
      const step = item.steps?.find(s => !s.done);
      const what = item.steps ? "Ziel " : "Vorgang ";
      const next = step ? " → " + step.title : item.steps?.length ? " · Ziel erreicht?" : "";
      return "• " + what + item.id + " · " + item.title + next;
    });
    if (items.length > 3) lines.push("Weitere Einträge unter „Offene Vorgänge“.");
    return [label + "\n" + lines.join("\n")];
  }).join("\n\n");
}

export async function taskReview(reads: TaskReads, today: string) {
  const page = await taskTools(reads, true).search({ from: null, through: today, match: null }).catch(() => null);
  if (!page) return "Ich konnte die Aufgaben gerade nicht prüfen.";
  const due = page.visible.filter(t => t.due_date && t.due_date <= today)
    .sort((a, b) => a.due_date!.localeCompare(b.due_date!));
  const rows = due.slice(0, 4).map(t => "• " + displayDate(t.due_date!) + " · " + displayTitle(t.title));
  if (page.more || due.length > 4) rows.push("Mehr unter „Offene Aufgaben“.");
  return rows.length ? "Bis heute fällige Aufgaben\n" + rows.join("\n") : "Bis heute sind keine offenen Aufgaben fällig.";
}
