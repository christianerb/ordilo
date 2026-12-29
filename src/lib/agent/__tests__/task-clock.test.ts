import { expect, it } from "vitest";
import { planningHint, pointTime } from "../initiative";
import { singleClockTime, draftFollowUp, resolveDraftClock, clockCorrection, retimeTitle } from "../task-clock";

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

it.each([
  ["Pickup 3:30 PM", "15:30"], ["Lunch 12 p.m.", "12:00"], ["Pickup 12:05 AM", "00:05"],
  ["2027-01-03 15:30", "15:30"], ["Meeting 8am", "08:00"], ["وصل ١٥:٣٠", "15:30"], ["१२:४५", "12:45"],
  ["集合１５：３０", "15:30"], ["Morgen 15:30 am Bahnhof", "15:30"],
])("normalizes an unambiguous clock locally · %s", (title, at) => {
  expect(singleClockTime(title)).toBe(at);
});

it.each(["3–5 pm", "12:30 am Bahnhof", "12:20:30", "28:00", "3:65 PM", "0 pm", "15:00 pm", "3 am Bahnhof",
  "12:00 UTC", "18:00+02:00", "3 PM / 15:00", "١٥:٣٠ — ١٧:٣٠"])(
  "keeps ambiguous or offset times out of a local plan · %s", title => expect(singleClockTime(title)).toBeUndefined());

it("avoids a false morning collision and preserves a foreign title in the real afternoon hint", () => {
  const title = "Pickup 3:30 PM";
  const now = new Date("2027-01-03T10:00:00Z");
  const check = (at: string) => planningHint({ day: "2027-01-04", at }, [title], [], [], {}, now);
  expect(check("03:30")).toBeUndefined();
  expect(check("15:30")).toContain(title);
  expect(retimeTitle(title, "16 Uhr")).toBeUndefined();
});

it("preserves a location after a clock without reinterpreting a real meridiem", () => {
  expect(retimeTitle("Hanna um 15:30 am Bahnhof abholen", "16 Uhr")).toBe("Hanna um 16 Uhr am Bahnhof abholen");
  expect(retimeTitle("Meet at 3:30 AM tomorrow", "16 Uhr")).toBeUndefined();
  expect(retimeTitle("Meet at 3:30 pm tomorrow", "16 Uhr")).toBeUndefined();
});
it.each(["Training 3 to 5 pm", "Training 3 pm to 5", "Essai 14 à 15:30", "１４時から１５：３０"])(
  "does not use a single endpoint in a word-separated span · %s", title => expect(singleClockTime(title)).toBeUndefined());

it.each(["Privat 8 um 13 Uhr", "Platform 8 at 1 pm"])(
  "separates an item number from a point time in both readers · %s", title => {
    expect(singleClockTime(title)).toBe("13:00");
    expect(pointTime(title)).toBe("13:00");
  });
