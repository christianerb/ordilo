import { expect, it } from "vitest";
import { draftFollowUp, resolveDraftClock, clockCorrection, retimeTitle } from "../task-clock";

it("handles an addition and a correction without changing the rest of the title", () => {
  expect(clockCorrection("15 Uhr")).toBe("15 Uhr");
  expect(clockCorrection("Ach nee, 15:30 Uhr.")).toBe("15:30 Uhr");
  expect(retimeTitle("Paket holen", "15 Uhr")).toBe("Paket holen um 15 Uhr");
  expect(retimeTitle("Um 15 Uhr Paket holen", "15:30 Uhr")).toBe("Um 15:30 Uhr Paket holen");
});
it.each(["15", "15:70", "25 Uhr", "Nicht 15 Uhr", "Erinnere mich um 15 Uhr", "15 Uhr?"])
("does not interpret %s as a replacement", text => expect(clockCorrection(text)).toBeUndefined());
it.each(["15 Uhr bis 16 Uhr", "Paket bis 17 Uhr holen", "Bus 15 nehmen", "Paket abends holen"])
("leaves ambiguous titles alone: %s", title => expect(retimeTitle(title, "15 Uhr")).toBeUndefined());

it("anchors half hours only near an existing clock and recognizes explicit resumption", () => {
  const at = "2026-12-31T23:10:00Z";
  const change = draftFollowUp("Zurück zur Aufgabe, doch um halb vier.",at)!;
  expect(draftFollowUp("Doch morgen um 15 Uhr",at)).toMatchObject({ time: "15 Uhr", due: "2027-01-02" });
  expect(change.resume).toBe(true);
  expect(resolveDraftClock(change,"Hanna um 15 Uhr abholen")).toBe("15:30 Uhr");
  expect(resolveDraftClock(change,"Hanna abholen")).toBeUndefined();
  expect(resolveDraftClock(change,"Hanna um 8 Uhr abholen")).toBeUndefined();
  expect(draftFollowUp("15:30 Uhr",at)?.resume).toBe(false);
  expect(draftFollowUp("Zurück zur Aufgabe, 15 Uhr und löschen",at)).toBeUndefined();
});
