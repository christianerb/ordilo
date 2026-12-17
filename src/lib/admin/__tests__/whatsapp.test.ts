// @vitest-environment node
import { expect, it, vi } from "vitest";
import { whatsappHealth } from "../whatsapp";

const { verified, from } = vi.hoisted(() => ({ verified: vi.fn(), from: vi.fn() }));
vi.mock("../access", () => ({ getVerifiedAdmin: verified }));
vi.mock("@/lib/supabase/admin", () => ({ createClient: () => ({ from }) }));

it("requires a verified admin and fetches counts only, never payloads", async () => {
  verified.mockResolvedValueOnce(null).mockResolvedValue({ id: "admin" });
  expect(await whatsappHealth()).toBeNull();
  expect(from).not.toHaveBeenCalled();
  const select = vi.fn().mockReturnThis();
  let index = 0;
  from.mockImplementation(() => ({
    select, eq: vi.fn().mockReturnThis(), gte: vi.fn().mockReturnThis(), not: vi.fn().mockReturnThis(),
    lt: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(), count: ++index, error: index === 7,
  }));
  expect(await whatsappHealth()).toEqual({ sent: 1, waiting: 2, overdue: 3, dead: 4, files: 5, voice: 6 });
  expect(await whatsappHealth()).toBeNull();
  for (const args of select.mock.calls) expect(args).toEqual(["id", { count: "exact", head: true }]);
});
