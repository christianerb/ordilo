import { expect, it } from "vitest";
import { draftDay, reminderTime } from "../quick";

const received = "2026-12-17T17:00:00Z";

it("resolves relative and Berlin times from receipt, including midnight", () => {
  expect(reminderTime(Date.parse(received),"10","Minuten")).toBe("2026-12-17T17:10:00.000Z");
  expect(reminderTime(Date.parse(received),undefined,undefined,"morgen","07","15")).toBe("2026-12-18T06:15:00.000Z");
  expect(reminderTime(Date.parse("2026-10-24T22:15:00Z"),undefined,undefined,"heute","02","30")).toBeUndefined();
});

it("recognizes explicit draft date changes across Berlin daylight saving boundaries", () => {
  expect(draftDay("Nein, Dienstag passt besser.",received)).toBe("2026-12-22");
  expect(draftDay("Mach daraus bitte morgen.",received)).toBe("2026-12-18");
  expect(draftDay("Nee, lieber übermorgen.", "2026-03-28T22:45:00Z")).toBe("2026-03-30");
  expect(draftDay("Lieber Sonntag", "2026-10-24T22:30:00Z")).toBe("2026-11-01");
  for (const q of ["Freitag","Morgen?","Lieber morgen um 10 Uhr","Lieber Montag oder Dienstag?","Nein"])
    expect(draftDay(q,received)).toBeUndefined();
});
