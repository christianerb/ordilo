import { expect, it } from "vitest";
import { calendarPrefix, permissions } from "../permissions";

it("requires consent before advertising task proposals", () => {
  const text = permissions("","",["tasks.read","tasks.propose"],false);
  expect(text).toContain("KI-Einwilligung");
  expect(text).not.toContain("nach deinem Klick");
});

it.each(["Termin\nZahnarzt morgen um 15 Uhr", "Verschiebe den Termin\tSport morgen um 14 Uhr", "Lösche\nTermin Sport morgen"])(
  "keeps explicit calendar requests away from task planning: %s", text => {
    expect(calendarPrefix.test(text)).toBe(true);
  });
