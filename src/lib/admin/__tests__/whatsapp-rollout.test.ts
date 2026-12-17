// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { pilotWarnings } from "../whatsapp-rollout";

const verified = vi.hoisted(() => vi.fn());
vi.mock("../access", () => ({ getVerifiedAdmin: verified }));
afterEach(() => vi.unstubAllEnvs());

it("reports inconsistent rollout settings without identifiers to verified admins only", async () => {
  const id = randomUUID();
  const number = "49123456789";
  verified.mockResolvedValueOnce(null).mockResolvedValue({ id });
  vi.stubEnv("ORDILO_AGENT_WHATSAPP","1");
  vi.stubEnv("ORDILO_AGENT_LOOP","1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS",id);
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT",number);
  vi.stubEnv("ORDILO_AGENT_CALENDAR_WRITE_BINDING",randomUUID());
  vi.stubEnv("ORDILO_AGENT_ARCHIVE_BINDING",id);
  vi.stubEnv("ORDILO_AGENT_ARCHIVE_IDS","invalid");
  expect(await pilotWarnings()).toBeNull();
  const text = JSON.stringify(await pilotWarnings());
  expect(text).toContain("Kalenderfreigaben");
  expect(text).toContain("Archivfreigabe");
  expect(text).not.toContain(number);
  expect(text).not.toContain(id);
  expect(text).not.toContain("invalid");
  vi.stubEnv("ORDILO_AGENT_CALENDAR_WRITE_BINDING","");
  vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING",randomUUID());
  expect(JSON.stringify(await pilotWarnings())).toContain("Kalenderfreigaben");
  vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING",id);
  expect(JSON.stringify(await pilotWarnings())).not.toContain("Kalenderfreigaben");
});
