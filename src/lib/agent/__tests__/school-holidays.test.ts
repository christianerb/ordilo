import { extendedPilot } from "../capabilities";
import { expect, it, vi } from "vitest";
import { findHoliday, resolveBreak, knownHamburg, type HolidayRequest } from "../school-holidays";

const received = "2026-12-16T17:00:00Z";
const request: HolidayRequest = { name: "Herbstferien", year: null, write: true };
const cell = "<td><strong>Herbstferien:</strong><br/>Mo., 11.10.2027 bis Fr., 22.10.2027</td>";
it("binds resumption to verified periods, locations and years", () => {
  const prior = { name:"Herbstferien" as const, year:2027 };
  const again = { purpose:"preview",name:null,region:"unspecified",year:null } as const;
  expect(resolveBreak(again)).toBeUndefined();
  expect(resolveBreak(again,prior)).toEqual({ ...prior, purpose:"preview", region:"hamburg" });
  expect(resolveBreak({...again,year:2028},prior)).toMatchObject({name:"Herbstferien",year:2028});
  expect(resolveBreak({...again,region:"other"},prior)?.region).toBe("other");
  expect(resolveBreak({...again,name:"Sommerferien"},prior)).toMatchObject({year:null,region:"unspecified"});
  const location = {...again,purpose:"region",region:"hamburg"} as const;
  expect(resolveBreak(location,prior)).toBeUndefined();
  expect(resolveBreak(location,undefined,true)).toEqual({purpose:"region",region:"hamburg"});
  for (const change of [{name:prior.name},{year:2031},{region:"unspecified" as const}])
    expect(resolveBreak({...location,...change},undefined,true)).toBeUndefined();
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
