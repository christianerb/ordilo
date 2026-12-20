import { afterEach, expect, it, vi } from "vitest";
import { day, received } from "@/lib/ai/evals/agent-dialog";
import { calendarReadEnabled, calendarWriteFeatureEnabled, conversationalPilot, learningFeatureEnabled, webSearchEnabled, whatsappPilot } from "../capabilities";
import { turnResult } from "../contracts";
import { PlanningError, runAgentTurn } from "../run";

afterEach(() => { vi.unstubAllEnvs(); });

it("enables all WhatsApp agent features by default and respects kill-switches and allowlists", () => {
  expect(whatsappPilot(day[0].id)).toBe(true);
  expect(conversationalPilot(day[0].id, "49123456789")).toBe(true);
  expect(learningFeatureEnabled(day[0].id)).toBe(true);
  expect(webSearchEnabled()).toBe(true);
  expect(calendarReadEnabled(day[0].id)).toBe(true);
  expect(calendarWriteFeatureEnabled(day[0].id)).toBe(true);

  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "0");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", day[0].id);
  expect(whatsappPilot(day[0].id)).toBe(false);
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  expect(whatsappPilot(day[0].id)).toBe(true);
  expect(whatsappPilot(day[1].id)).toBe(false);
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", "*");
  expect(whatsappPilot(day[0].id)).toBe(true);
  vi.stubEnv("ORDILO_AGENT_WEB", "0");
  expect(webSearchEnabled()).toBe(false);
  vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING", "0");
  expect(calendarReadEnabled(day[0].id)).toBe(false);
  expect(calendarWriteFeatureEnabled(day[0].id)).toBe(false);
});

it.each(["confirm", "execute", "tasks.dismiss", "tasks.reopen"])("refuses model operation %s", async action => {
  const list = vi.fn();
  expect(turnResult.safeParse({ kind: action }).success).toBe(false);
  await expect(runAgentTurn({ received, text: "Test", scopes: ["tasks.propose"] },
    { plan: async () => [{ action }], get: vi.fn(), list })).rejects.toBeInstanceOf(PlanningError);
  expect(list).not.toHaveBeenCalled();
});
