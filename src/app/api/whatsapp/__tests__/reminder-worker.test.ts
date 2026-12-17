// @vitest-environment node
import { expect, it, vi } from "vitest";
import { POST } from "../reminders/route";

const { auth, drain, admin } = vi.hoisted(() => ({ auth: vi.fn(), drain: vi.fn(), admin: vi.fn() }));
vi.mock("@/lib/scheduler-auth", () => ({ requireScheduledWorkerAuth: auth }));
vi.mock("@/lib/supabase/admin", () => ({ createClient: admin }));
vi.mock("@/lib/whatsapp/worker", () => ({ drainWhatsApp: drain }));

it("only drains reminders after scheduler authentication", async () => {
  const request = new Request("https://example.invalid/api/whatsapp/reminders", { method: "POST" });
  auth.mockResolvedValueOnce(new Response(null, { status: 401 })).mockResolvedValueOnce(null);
  expect((await POST(request)).status).toBe(401);
  expect(admin).not.toHaveBeenCalled();
  expect(drain).not.toHaveBeenCalled();
  const client = {};
  admin.mockReturnValue(client);
  expect((await POST(request)).status).toBe(204);
  expect(auth).toHaveBeenCalledWith(request);
  expect(drain).toHaveBeenCalledExactlyOnceWith(client, true);
});
