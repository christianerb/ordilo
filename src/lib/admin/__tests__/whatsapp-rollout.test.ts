// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { metaNumberStatus, pilotWarnings } from "../whatsapp-rollout";

const verified = vi.hoisted(() => vi.fn());
vi.mock("../access", () => ({ getVerifiedAdmin: verified }));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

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

it("reports missing templates and pilot restrictions without exposing values", async () => {
  verified.mockResolvedValue({ id: randomUUID() });
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", "*");
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", "49123456789");
  vi.stubEnv("WHATSAPP_TEMPLATE_BRIEFING", " ");
  vi.stubEnv("WHATSAPP_TEMPLATE_WEEKLY", "weekly_private");
  vi.stubEnv("WHATSAPP_TEMPLATE_NUDGE", undefined);
  const warnings = (await pilotWarnings())?.join(" ");
  expect(warnings).toContain("Morgenbriefing, Familienhinweise");
  expect(warnings).toContain("Testnummer");
  expect(warnings).not.toMatch(/49123456789|weekly_private|Wochenbriefing/);
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", undefined);
  vi.stubEnv("WHATSAPP_TEMPLATE_BRIEFING", "morning");
  vi.stubEnv("WHATSAPP_TEMPLATE_NUDGE", "nudge");
  expect((await pilotWarnings())?.join(" ")).not.toMatch(/Vorlage|Testnummer/);
});

it("checks the sending number only for admins without returning Graph data", async () => {
  const number = "49123456789";
  const token = randomUUID();
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "123");
  vi.stubEnv("WHATSAPP_NUMBER", number);
  vi.stubEnv("WHATSAPP_GRAPH_VERSION", "v22.0");
  vi.stubEnv("WHATSAPP_APP_SECRET", randomUUID());
  vi.stubEnv("WHATSAPP_VERIFY_TOKEN", randomUUID());
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", token);
  vi.stubEnv("WHATSAPP_DATA_KEY", "a".repeat(64));
  const graph = vi.fn()
    .mockResolvedValueOnce(Response.json({ display_phone_number: "+49 123 456789" }))
    .mockResolvedValueOnce(Response.json({ display_phone_number: "+49 987654321" }))
    .mockResolvedValueOnce(Response.json({ error: token }, { status: 403 }))
    .mockRejectedValueOnce(new Error(number));
  vi.stubGlobal("fetch", graph);
  verified.mockResolvedValueOnce(null).mockResolvedValue({ id: randomUUID() });
  expect(await metaNumberStatus()).toBeNull();
  expect(graph).not.toHaveBeenCalled();
  expect(await metaNumberStatus()).toContain("stimmt mit Ordilo überein");
  expect(graph).toHaveBeenCalledWith("https://graph.facebook.com/v22.0/123?fields=display_phone_number",
    expect.objectContaining({ cache: "no-store", redirect: "error", headers: { Authorization: "Bearer " + token } }));
  expect(await metaNumberStatus()).toContain("weicht");
  for (const result of [await metaNumberStatus(), await metaNumberStatus()]) {
    expect(result).toContain("nicht bestätigen");
    expect(result).not.toContain(number);
    expect(result).not.toContain(token);
  }
});

it("accepts a binding allowlist without a recipient filter", async () => {
  verified.mockResolvedValue({ id: randomUUID() });
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", randomUUID());
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", undefined);
  const warnings = (await pilotWarnings())?.join(" ");
  expect(warnings).toContain("begrenzt");
  expect(warnings).not.toContain("ungültig");
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", "");
  expect((await pilotWarnings())?.join(" ")).toContain("ungültig");
});
