import { expect, it } from "vitest";
import { occupied } from "../availability";

const event = { title: "Privat", starts_on: "2027-10-04", ends_on: "2027-10-04", recurrence: "weekly",
  recurrence_until: null, recurrence_exceptions: ["2027-10-11"] };
it("covers recurrences, exceptions and multi-day overlaps without revealing titles", () => {
  expect(occupied([event, { ...event, recurrence: "none", starts_on: "2027-10-14", ends_on: "2027-10-15" }],
    "2027-10-11", "2027-10-22")).toEqual(["2027-10-14", "2027-10-15", "2027-10-18"]);
});
it("never reports a free calendar from incomplete data", () => {
  expect(() => occupied(Array(501).fill(event), "2027-10-11", "2027-10-22")).toThrow();
  expect(() => occupied([], "2027-01-01", "2027-10-22")).toThrow();
});
