// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { isolatedAnswer, isolatedReply } from "../isolated-answer";

const quota = vi.hoisted(() => ({ billingEntitlementsEnabled: () => true,
  reserveMonthlyUsage: vi.fn(), releaseMonthlyUsage: vi.fn() }));
vi.mock("@/lib/billing/quota", () => quota);
const rpc = vi.fn();
const client = { rpc } as unknown as Parameters<typeof isolatedAnswer>[0];
const job = { id: 1, lease: "claim", event_key: "event" };
const auth = { family: "family", actor: "actor" };
const generate = vi.fn(async (_actor: string, _input: string, unavailable: () => void) => {
  unavailable();
  return "unavailable";
});

beforeEach(() => {
  vi.clearAllMocks();
  rpc.mockResolvedValue({ data: {} });
  quota.reserveMonthlyUsage.mockResolvedValue({ allowed: true });
});

it("checks both budgets and blocks duplicates before generation", async () => {
  rpc.mockResolvedValueOnce({ data: { limited: true } }).mockResolvedValueOnce({ error: true });
  quota.reserveMonthlyUsage.mockResolvedValueOnce({ allowed: false }).mockResolvedValueOnce({ allowed: true, duplicate: true });
  for (let i = 0; i < 4; i++) await isolatedAnswer(client, job, auth, "text", generate);
  expect(generate).not.toHaveBeenCalled();
  expect(quota.reserveMonthlyUsage).toHaveBeenCalledTimes(2);
  expect(quota.releaseMonthlyUsage).not.toHaveBeenCalled();
});

it("releases the monthly reservation only for failed answers and keeps follow-ups separate", async () => {
  await isolatedAnswer(client, job, auth, "text", generate);
  await isolatedAnswer(client, job, auth, "text", async () => "ok");
  expect(rpc).toHaveBeenCalledWith("wa_reserve", expect.objectContaining({ reply_to: "isolated", job: 1 }));
  expect(quota.releaseMonthlyUsage).toHaveBeenCalledTimes(1);
  expect(quota.releaseMonthlyUsage).toHaveBeenCalledWith({ familyId: "family", metric: "chat_answer", operationKey: "wa:event" }, client);
});

it("does not charge for local help", async () => {
  expect(await isolatedAnswer(client, job, auth, "", async () => "help")).toBe("help");
  expect(rpc).not.toHaveBeenCalled();
  expect(quota.reserveMonthlyUsage).not.toHaveBeenCalled();
});

it("binds isolated replies to the live delivery revision without reading the sealed history", async () => {
  const revision = "c40668ef-92c7-41d3-9223-d3df0eff7575";
  const respond = vi.fn(async () => "ok");
  rpc.mockResolvedValueOnce({ data: { revision, get sealed() { throw Error("No history access"); } } });
  expect(await isolatedReply(client, job, auth, "text", respond)).toEqual({
    private: true, conversational: true, memoryRevision: revision, text: "ok",
  });
  expect(respond).toHaveBeenCalledWith(auth.actor, "text", expect.any(Function));
  rpc.mockResolvedValueOnce({ error: true });
  expect((await isolatedReply(client, job, auth, "text", respond)).text).toContain("Freigabe");
  expect(respond).toHaveBeenCalledTimes(1);
});
