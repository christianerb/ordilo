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
