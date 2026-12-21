import { expect, it } from "vitest";
import { draftDay, quickRequest } from "../quick";

const received = "2026-12-17T17:00:00Z";

it("resolves relative and Berlin times from receipt, including midnight", () => {
  expect(quickRequest("Erinnere mich in 10 Minuten an die Wäsche. Danke!", received))
    .toEqual({ kind: "reminder", at: "2026-12-17T17:10:00.000Z", subject: "die Wäsche" });
  expect(quickRequest("Erinner mich morgen um 07:15 Uhr an Brot, vielen Dank!", received))
    .toMatchObject({ at: "2026-12-18T06:15:00.000Z", subject: "Brot" });
  expect(quickRequest("Offene Aufgaben für morgen.", received))
    .toMatchObject({ intent: { from: "2026-12-18", through: "2026-12-18" } });
  expect(quickRequest("Erinnere mich um 02:30 an Brot", "2026-10-24T22:15:00Z")).toBeUndefined();
});

it.each(["Was steht heute an?", "Erinnere mich um 15 Uhr an die Aufgabe.",
  "Erinnere mich um 17 Uhr an Brot und schau nach dem Wetter", "Leg bitte keine Aufgabe an",
  "Leg mir eine Aufgabe an und erinnere mich", "Kannst du eine Aufgabe verschieben?", "Danke!"])
("leaves %s to the conversation", text => expect(quickRequest(text, received)).toBeUndefined());

it("keeps dated task titles verbatim and leaves ambiguous edits to planning", () => {
  expect(quickRequest("Aufgabe für morgen, um 15 Uhr das Paket holen. Danke!", received))
    .toMatchObject({ kind: "direct", intent: { action: "create", title: "um 15 Uhr das Paket holen", due: "2026-12-18" } });
  expect(quickRequest("Aufgabe für heute, Rechnung überweisen", received)?.kind).toBe("direct");
  for (const text of ["Aufgabe für heute, übermorgen Brot kaufen", "Aufgabe für heute löschen", "Aufgabe für morgen, um 29 Uhr Brot kaufen",
    "Aufgabe für heute, stattdessen morgen Brot kaufen", "Aufgabe für heute, erinnere mich ans Einkaufen"]) {
    expect(quickRequest(text, received)?.kind).not.toBe("direct");
  }
});

it.each([
  ["Kannst du eine Aufgabe für mich einstellen, dass ich Hanna heute um 15 Uhr hole?", "Hanna um 15 Uhr holen"],
  ["Kannst du mir bitte eine Aufgabe anlegen, dass ich heute Hanna um 15:30 Uhr abhole?", "Hanna um 15:30 Uhr abholen"],
  ["Aufgabe für heute, Hanna um 15 Uhr abholen.", "Hanna um 15 Uhr abholen"],
  ["Aufgabe für heute, Eva um 14 Uhr anrufen.", "Eva um 14 Uhr anrufen"],
])("prepares a dated spoken request without a planning call: %s", (text,title) => {
  expect(quickRequest(text,received)).toMatchObject({ kind: "direct", intent: { action: "create", title, due: "2026-12-17" } });
});

it.each([
  "Kannst du eine Aufgabe für mich einstellen, dass ich Hanna heute um 25 Uhr hole?",
  "Kannst du eine Aufgabe für mich einstellen, dass ich Hanna um 15 Uhr hole?",
  "Kannst du eine Aufgabe für mich einstellen, dass ich heute Hanna morgen um 15 Uhr hole?",
  "Aufgabe für heute, Hanna um 15 Uhr abholen und erinnere mich.",
  "Aufgabe für heute, Hanna nicht um 15 Uhr abholen.",
  "Erinnere mich heute um 15 Uhr daran, Hanna abzuholen.",
])("does not bypass planning for %s", text => {
  expect(quickRequest(text,received)?.kind).not.toBe("direct");
});
it("understands natural German half-hour/quarter-hour reminders and übermorgen task lists", () => {
  expect(quickRequest("Erinnere mich in einer halben Stunde an die Waschmaschine", received))
    .toEqual({ kind: "reminder", at: "2026-12-17T17:30:00.000Z", subject: "die Waschmaschine" });
  expect(quickRequest("Erinner mich in einer Viertelstunde an den Ofen!", received))
    .toEqual({ kind: "reminder", at: "2026-12-17T17:15:00.000Z", subject: "den Ofen" });
  expect(quickRequest("Offene Aufgaben für übermorgen", received))
    .toMatchObject({ kind: "direct", intent: { action: "list", from: "2026-12-19", through: "2026-12-19" } });
  expect(quickRequest("Zeig mir meine offenen Aufgaben", received))
    .toMatchObject({ kind: "direct", intent: { action: "list", from: null, through: null } });
});

it("recognizes explicit draft date changes across Berlin daylight saving boundaries", () => {
  expect(draftDay("Nein, Dienstag passt besser.",received)).toBe("2026-12-22");
  expect(draftDay("Mach daraus bitte morgen.",received)).toBe("2026-12-18");
  expect(draftDay("Nee, lieber übermorgen.", "2026-03-28T22:45:00Z")).toBe("2026-03-30");
  expect(draftDay("Lieber Sonntag", "2026-10-24T22:30:00Z")).toBe("2026-11-01");
  for (const q of ["Freitag","Morgen?","Lieber morgen um 10 Uhr","Lieber Montag oder Dienstag?","Nein"])
    expect(draftDay(q,received)).toBeUndefined();
});
