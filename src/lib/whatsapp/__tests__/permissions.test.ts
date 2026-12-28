import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { calendarPrefix, permissions } from "../permissions";

afterEach(() => vi.unstubAllEnvs());

it("requires consent before advertising task proposals", () => {
  const text = permissions("","",["tasks.read","tasks.propose"],false);
  expect(text).toContain("KI-Einwilligung");
  expect(text).not.toContain("nach deinem Klick");
});

it.each(["Termin\nZahnarzt morgen um 15 Uhr", "Verschiebe den Termin\tSport morgen um 14 Uhr", "Lösche\nTermin Sport morgen"])(
  "keeps explicit calendar requests away from task planning: %s", text => {
    expect(calendarPrefix.test(text)).toBe(true);
  });

it("describes default-on family archive search, optional allowlist, and kill-switch accurately", () => {
  const binding = randomUUID();
  const recipient = "491701234567";
  const full = permissions(binding, recipient, ["tasks.read"], true);
  expect(full).toContain("bestätigten Familiendokumenten suchen (ohne Zugangsdaten)");

  vi.stubEnv("ORDILO_AGENT_ARCHIVE_IDS", randomUUID());
  const restricted = permissions(binding, recipient, ["tasks.read"], true);
  expect(restricted).toContain("einzeln freigegebenen Archivdokumenten");

  vi.stubEnv("ORDILO_AGENT_ARCHIVE_BINDING", "0");
  const disabled = permissions(binding, recipient, ["tasks.read"], true);
  expect(disabled).toContain("Archiv ist gesperrt");
});
