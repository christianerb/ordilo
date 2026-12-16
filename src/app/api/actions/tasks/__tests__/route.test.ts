import { expect, it, vi } from "vitest";
import { POST } from "../route";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/require-user", () => ({ requireUser: async () => ({ status: null }) }));
vi.mock("@/lib/supabase/server", () => ({ getBearerToken: () => null, createClient: () => ({ rpc }) }));

const id = "660e8400-e29b-41d4-a716-446655440001";
function request(values: object, origin = "https://ordilo.de") {
  return new Request("https://ordilo.de/api/actions/tasks", {
    method: "POST", headers: { origin }, body: JSON.stringify({ requestKey: id, id, values }),
  });
}

it("blocks cross-origin writes and unexpected fields before dispatch", async () => {
  expect((await POST(request({ status: "done" }, "https://example.org"))).status).toBe(403);
  expect((await POST(request({ confirmed: true }))).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});

it("passes the original request key and reports a conflicting retry", async () => {
  rpc.mockResolvedValueOnce({ data: { error: "CONFLICT" } });
  expect((await POST(request({ status: "dismissed" }))).status).toBe(409);
  expect(rpc).toHaveBeenCalledWith("submit_task_form", expect.objectContaining({
    kind: "tasks.dismiss", target: id, request_key: id, patch: { status: "dismissed" },
  }));
});
