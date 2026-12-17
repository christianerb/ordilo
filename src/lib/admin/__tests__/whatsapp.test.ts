// @vitest-environment node
import { expect, it, vi } from "vitest";
import { voiceTimings, whatsappHealth, whatsappTimings } from "../whatsapp";

const { verified, from, rpc } = vi.hoisted(() => ({ verified: vi.fn(), from: vi.fn(), rpc: vi.fn() }));
vi.mock("../access", () => ({ getVerifiedAdmin: verified }));
vi.mock("@/lib/supabase/admin", () => ({ createClient: () => ({ from, rpc }) }));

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

it("restricts latency aggregates to admins and rejects malformed samples", async () => {
  verified.mockResolvedValueOnce(null).mockResolvedValue({ id: "admin" });
  expect(await whatsappTimings()).toBeNull();
  expect(rpc).not.toHaveBeenCalled();
  const data = { samples: 2, median: 1000, p95: 5000, dispatch: 500, voice: 1, fast: 0, download: 900, transcription: 1200 };
  rpc.mockResolvedValueOnce({ data }).mockResolvedValueOnce({ data: { ...data, text: "private" } });
  expect(await whatsappTimings()).toEqual(data);
  expect(rpc).toHaveBeenCalledWith("wa_health_metrics", {});
  expect(await whatsappTimings()).toBeNull();
});

it("exposes only numeric voice percentiles to verified admins", async () => {
  rpc.mockReset();
  verified.mockResolvedValueOnce(null).mockResolvedValue({ id: "admin" });
  expect(await voiceTimings()).toBeNull();
  expect(rpc).not.toHaveBeenCalled();
  const data = { samples: 1, median: 3300, p95: 3300, preparation: 2600, dispatch: 700 };
  rpc.mockResolvedValueOnce({ data }).mockResolvedValueOnce({ data: { ...data, transcript: "private" } });
  expect(await voiceTimings()).toEqual(data);
  expect(rpc).toHaveBeenCalledWith("wa_voice_latency", {});
  expect(await voiceTimings()).toBeNull();
});
