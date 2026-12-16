import { extendedPilot } from "../capabilities";
import { expect, it, vi } from "vitest";
import { findHoliday, holidayIntent, knownHamburg, type HolidayRequest } from "../school-holidays";

const received = "2026-12-16T17:00:00Z";
const request: HolidayRequest = { name: "Herbstferien", year: null, write: true };
const cell = "<td><strong>Herbstferien:</strong><br/>Mo., 11.10.2027 bis Fr., 22.10.2027</td>";
it("separates questions from calendar requests and honors explicit places", () => {
  expect(holidayIntent("Hey, trag bei uns mal bitte die ganzen Schulherbstferien ein", received)?.request).toEqual(request);
  expect(holidayIntent("Wann sind die Herbstferien in Hamburg?", received)).toMatchObject({ hamburg: true, request: { write: false } });
  expect(holidayIntent("Trag die Herbstferien für 2028 ein", received)?.request?.year).toBe(2028);
  expect(holidayIntent("Wann sind die Herbstferien in bremen?", received)?.other).toBe(true);
  expect(holidayIntent("Sommerferien und Herbstferien", received)?.question).toBeTruthy();
  expect(holidayIntent("Trag die Herbstferien in meinen Kalender ein", received)?.other).toBe(false);
  expect(holidayIntent("Trag die Herbstferien in meinen Kalender für Bremen ein", received)?.other).toBe(true);
  expect(holidayIntent("Meine Aufgaben", received)).toBeUndefined();
});
it("requires explicit, unambiguous remembered location", () => {
  expect(knownHamburg(["Wir sind in Hamburg."])).toBe(true);
  expect(knownHamburg(["Wir sind in Hamburg", "Wohnort: Berlin"])).toBe(false);
  expect(knownHamburg(["Hamburg besuchen"])).toBe(false);
});
it("uses the nearest published range and refuses ambiguity, bad dates and missing years", () => {
  const today = received.slice(0, 10);
  expect(findHoliday(cell.replaceAll("2027", "2026") + cell, request, today))
    .toEqual({ start: "2027-10-11", end: "2027-10-22" });
  expect(findHoliday(cell + cell.replace("22.", "23."), request, today)).toBeUndefined();
  expect(findHoliday(cell.replace("22.", "32."), request, today)).toBeUndefined();
  expect(findHoliday(cell, { ...request, year: 2028 }, today)).toBeUndefined();
  expect(findHoliday(cell.replace("Herbst", "Sommer"), request, today)).toBeUndefined();
});

it.runIf(process.env.ORDILO_HAMBURG_HTML)("parses the public city page fixture", () => {
  expect(findHoliday(process.env.ORDILO_HAMBURG_HTML!, request, "2026-12-16"))
    .toEqual({ start: "2027-10-11", end: "2027-10-22" });
});

it("requires both the selected binding and the verified recipient", () => {
  const binding = "660e8400-e29b-41d4-a716-446655440001";
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", binding);
  vi.stubEnv("ORDILO_WHATSAPP_DOCUMENT_BINDINGS", binding);
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", "49123456789");
  try {
    expect(extendedPilot(binding, "49123456789")).toBe(true);
    expect(extendedPilot(binding, "49999999999")).toBe(false);
    expect(extendedPilot(binding.replace(/1$/, "2"), "49123456789")).toBe(false);
  } finally { vi.unstubAllEnvs(); }
});
