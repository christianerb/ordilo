// @vitest-environment node
import { expect, it, vi } from "vitest";
import { POST } from "../proactive/route";

const { auth, run, admin } = vi.hoisted(() => ({ auth: vi.fn(), run: vi.fn(), admin: vi.fn() }));
vi.mock("@/lib/scheduler-auth", () => ({ requireScheduledWorkerAuth: auth }));
vi.mock("@/lib/supabase/admin", () => ({ createClient: admin }));
vi.mock("@/lib/whatsapp/proactive", () => ({ runProactiveWhatsApp: run }));

it("authenticates the scheduler and surfaces failures without leaking internal errors", async () => {
  const request = new Request("https://example.invalid/api/whatsapp/proactive", { method: "POST" });
  auth.mockResolvedValueOnce(new Response(null, { status: 401 })).mockResolvedValue(null);
  expect((await POST(request)).status).toBe(401);
  expect(admin).not.toHaveBeenCalled();
  run.mockResolvedValueOnce({ morning: 1 }).mockResolvedValueOnce({ failures: 1 }).mockRejectedValueOnce(Error("private"));
  expect((await POST(request)).status).toBe(200);
  expect((await POST(request)).status).toBe(503);
  const failed = await POST(request);
  expect(failed.status).toBe(503);
  expect(await failed.text()).not.toContain("private");
});
