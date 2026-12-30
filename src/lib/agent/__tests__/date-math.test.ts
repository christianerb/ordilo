import { expect, it } from "vitest";
import { nextWeekday, reminderTime } from "../date-math";

const received = "2026-12-17T17:00:00Z";

it("resolves relative and Berlin times from receipt, including midnight", () => {
  expect(reminderTime(Date.parse(received),"10","Minuten")).toBe("2026-12-17T17:10:00.000Z");
  expect(reminderTime(Date.parse(received),undefined,undefined,"morgen","07","15")).toBe("2026-12-18T06:15:00.000Z");
  expect(reminderTime(Date.parse("2026-10-24T22:15:00Z"),undefined,undefined,"heute","02","30")).toBeUndefined();
});

it("chooses the next weekday across Berlin date boundaries", () => {
  expect(nextWeekday(2, Date.parse(received))).toBe("2026-12-22");
  expect(nextWeekday(0, Date.parse("2026-10-24T22:30:00Z"))).toBe("2026-11-01");
});
