import { expect, it, vi } from "vitest";
import { GET, POST } from "../route";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/require-user", () => ({ requireUser: async () => ({ status: null }) }));
vi.mock("@/lib/supabase/server", () => ({ getBearerToken: () => null, createClient: () => ({ rpc }) }));

const id = "660e8400-e29b-41d4-a716-446655440001";
const path = "https://ordilo.de/api/connections?familyId=" + id;

it("allows only decisions on existing bindings, never account creation or actor overrides", async () => {
  const request = (extra: object) => new Request(path, {
    method: "POST", headers: { origin: "https://ordilo.de" },
    body: JSON.stringify({ familyId: id, id, operation: "allow", scopes: ["tasks.read"], ...extra }),
  });
  expect((await POST(request({ actor: id }))).status).toBe(400);
  expect((await POST(request({ operation: "stage" }))).status).toBe(400);
  expect((await POST(request({ scopes: ["tasks.execute"] }))).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValueOnce({ data: { connections: [] } });
  expect((await POST(request({}))).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith("manage_channels", {
    family: id, connection_id: id, operation: "allow", scopes: ["tasks.read"],
  });
});

it("does not pass through unexpected private response fields", async () => {
  rpc.mockResolvedValueOnce({ data: { connections: [], subject_digest: "private" } });
  const result = await GET(new Request(path));
  expect(result.status).toBe(500);
  expect(await result.text()).not.toContain("private");
});
