import { expect, it } from "vitest";
import { day, received, tomorrow } from "@/lib/ai/evals/agent-dialog";
import { proposalText, savedText } from "../task-copy";

const target = { title: "TÜV buchen", due: tomorrow };

it("asks before creating and describes the actual saved task afterward", () => {
  expect(proposalText({ action: "tasks.create", title: null, due: null,
    values: { title: target.title, due_date: tomorrow } }, received))
    .toBe("Soll ich dir „TÜV buchen“ für morgen (17. Dezember) auf die Liste setzen?");
  expect(savedText(day[1], received)).toContain("steht jetzt für morgen (17. Dezember)");
  expect(savedText({ ...day[1], status: "done" }, received)).toContain("abgehakt");
});

it("keeps all changes visible and distinguishes removing a date from leaving it alone", () => {
  const base = { action: "tasks.update" as const, ...target };
  expect(proposalText({ ...base, values: { title: "Termin", due_date: "2026-12-18" } }, received))
    .toBe("Soll ich „TÜV buchen“ in „Termin“ umbenennen und von morgen (17. Dezember) auf Freitag (18. Dezember) verschieben?");
  expect(proposalText({ ...base, values: { due_date: null } }, received))
    .toBe("Soll ich bei „TÜV buchen“ die Frist für morgen (17. Dezember) entfernen?");
  expect(proposalText({ ...base, values: { title: "Termin", due_date: null } }, received))
    .toBe("Soll ich „TÜV buchen“ in „Termin“ umbenennen und die Frist für morgen (17. Dezember) entfernen?");
  expect(proposalText({ ...base, values: { title: "Termin" } }, received)).not.toContain("entfernen");
  expect(proposalText({ ...target, action: "tasks.complete", values: {} }, received)).toContain("abhaken?");
});

it("handles Berlin midnight and names the year across New Year", () => {
  expect(savedText({ ...day[0], due_date: "2027-01-01" }, "2026-12-30T23:15:00Z"))
    .toContain("morgen (1. Januar 2027)");
});

it("reads back the time without promising a reminder", () => {
  const text = proposalText({ action: "tasks.create", title: null, due: null,
    values: { title: "Paket um 15 Uhr holen", due_date: tomorrow } }, received);
  expect(text).toContain("Paket um 15 Uhr holen");
  expect(text).toContain("Passt das so für deine Liste?");
  expect(text).not.toContain("erinnere");
});
