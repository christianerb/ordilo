// @vitest-environment node
import { expect, it, vi } from "vitest";
import { POST } from "../recovery/route";

const { auth, drain, admin, notices, config } = vi.hoisted(() => ({
  auth: vi.fn(), drain: vi.fn(), admin: vi.fn(), notices: vi.fn(), config: vi.fn() }));
vi.mock("@/lib/scheduler-auth", () => ({ requireScheduledWorkerAuth: auth }));
vi.mock("@/lib/supabase/admin", () => ({ createClient: admin }));
vi.mock("@/lib/whatsapp/worker", () => ({ drainWhatsApp: drain }));
vi.mock("@/lib/whatsapp/partner", () => ({ drainPartnerNotices: notices }));
vi.mock("@/lib/whatsapp/config", () => ({ whatsappConfig: config }));

it("only wakes the regular queue after scheduler authentication", async () => {
  const request = new Request("https://example.invalid/api/whatsapp/recovery", { method:"POST" });
  auth.mockResolvedValueOnce(new Response(null,{status:401})).mockResolvedValueOnce(null);
  expect((await POST(request)).status).toBe(401);
  expect(admin).not.toHaveBeenCalled();
  expect(drain).not.toHaveBeenCalled();
  const client = {};
  admin.mockReturnValue(client);
  expect((await POST(request)).status).toBe(204);
  expect(auth).toHaveBeenCalledWith(request);
  expect(drain).toHaveBeenCalledExactlyOnceWith(client);
});

it("finishes the message queue before reporting a failed partner queue", async () => {
  auth.mockResolvedValue(null);
  config.mockReturnValue({});
  let finish = () => {};
  drain.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }));
  notices.mockRejectedValueOnce(Error("Partner queue unavailable"));
  let settled = false;
  const response = POST(new Request("https://example.invalid", { method: "POST" })).finally(() => { settled = true; });
  const failure = expect(response).rejects.toThrow("Partner queue unavailable");
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(settled).toBe(false);
  finish();
  await failure;
});
