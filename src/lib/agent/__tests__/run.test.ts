import { afterEach, expect, it, vi } from "vitest";
import { day, received } from "@/lib/ai/evals/agent-dialog";
import { whatsappPilot } from "../capabilities";
import { turnResult } from "../contracts";
import { PlanningError, runAgentTurn } from "../run";

afterEach(() => { vi.unstubAllEnvs(); });

it("requires both explicit rollout settings and never accepts a wildcard", () => {
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "0");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", day[0].id);
  expect(whatsappPilot(day[0].id)).toBe(false);
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  expect(whatsappPilot(day[0].id)).toBe(true);
  expect(whatsappPilot(day[1].id)).toBe(false);
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", "*");
  expect(whatsappPilot(day[0].id)).toBe(false);
});

it.each(["confirm", "execute", "tasks.dismiss", "tasks.reopen"])("refuses model operation %s", async action => {
  const list = vi.fn();
  expect(turnResult.safeParse({ kind: action }).success).toBe(false);
  await expect(runAgentTurn({ received, text: "Test", scopes: ["tasks.propose"] },
    { plan: async () => [{ action }], get: vi.fn(), list })).rejects.toBeInstanceOf(PlanningError);
  expect(list).not.toHaveBeenCalled();
});
