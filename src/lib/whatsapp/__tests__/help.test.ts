// @vitest-environment node
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { whatsappHelp } from "../help";

it("describes automatic filing and only advertises enabled family archive access", () => {
  const binding = randomUUID();
  try {
    vi.stubEnv("ORDILO_AGENT_ARCHIVE_BINDING","0");
    const help = whatsappHelp("Hilfe Dateien",binding);
    expect(help).toContain("automatisch");
    expect(help).toContain("vor dem Download");
    expect(help).toContain("Jahre später");
    expect(help).toContain("Nicht speichern");
    expect(help).not.toContain("Suche im Archiv");
    vi.stubEnv("ORDILO_AGENT_ARCHIVE_BINDING",binding);
    expect(whatsappHelp("Hilfe Dokumente",binding)).toContain("Suche im Archiv");
  } finally { vi.unstubAllEnvs(); }
});
it("keeps ordinary questions out of the help menu", () => {
  const binding = randomUUID();
  expect(whatsappHelp("Hilfe",binding)).toContain("Offene Aufgaben");
  expect(whatsappHelp("Hilfe Aufträge",binding)).not.toContain("Autonomie");
  expect(whatsappHelp("Hilfe",binding)).toContain("Milch ist alle");
  expect(whatsappHelp("Hilfe Gedächtnis",binding)).toContain("Privat:");
  expect(whatsappHelp("Hilfe bei meiner Steuer",binding)).toBeUndefined();
});
