import { expect, it } from "vitest";
import { quickRequest } from "../quick";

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
