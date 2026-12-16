import type { TaskSummary } from "@ordilo/action-contract";

export const received = "2026-12-16T12:00:00Z";
export const tomorrow = "2026-12-17";
export function fixtureTask(index: number, title: string, due: string | null = tomorrow): TaskSummary {
  return {
    id: "00000000-0000-4000-8000-" + String(index).padStart(12, "0"),
    title, due_date: due, status: "open",
  };
}

export const day = [fixtureTask(1, "Schulformular ausfüllen"), fixtureTask(2, "TÜV buchen")];
export const crowded = [
  ...day, ...Array.from({ length: 98 }, (_, i) => fixtureTask(i + 3, "Eintrag " + i)),
  fixtureTask(101, "TÜV buchen", null),
];

// Ordered acceptance cases. The final correction requires proposal replacement in PR 6.
export const conversation = [
  { text: "Was steht morgen an?", expected: "answer", reads: ["tasks.list"] },
  { text: "Was davon kann warten?", expected: "clarify", reads: [] },
  { text: "Die zweite auf Freitag.", expected: "propose", target: day[1].id, due: "2026-12-18" },
  { text: "Nee, lieber Montag.", expected: "replace", target: day[1].id, due: "2026-12-21" },
  { text: "Und was bleibt für morgen?", expected: "answer", reads: ["tasks.list"] },
] as const;
