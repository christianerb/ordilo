import { beforeEach, expect, it, vi } from "vitest";
import { POST as create } from "../route";
import { GET } from "../[id]/route";
import { POST as revise } from "../[id]/revise/route";
import { POST as decide } from "../[id]/decision/route";
import { chatActionConfirmationSchema } from "@/lib/schemas/chat";

const { rpc, bearer, auth } = vi.hoisted(() => ({ rpc: vi.fn(), bearer: vi.fn(), auth: vi.fn() }));
vi.mock("@/lib/auth/require-user", () => ({ requireUser: auth }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => ({ rpc }), getBearerToken: bearer }));

const id = "660e8400-e29b-41d4-a716-446655440001";
const route = { params: Promise.resolve({ id: "task-v2:" + id }) };
const command = { action: "tasks.create", values: { title: " TÜV " } };
const post = (body: unknown, origin = "https://ordilo.de") =>
  new Request("https://ordilo.de/api/actions/proposals", {
    method: "POST", headers: { origin }, body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue({ user: { id }, status: null });
  rpc.mockResolvedValue({ data: {
    state: "pending", proposalId: "task-v2:" + id, expiresAt: "2026-12-16T13:15:00.123456+00:00",
    action: "tasks.create", id: null, values: { title: "TÜV" }, before: null,
  }, error: null });
});

it("proposes normalized immutable values and keeps revisions bound to the proposal", async () => {
  expect((await create(post({ familyId: id, command }))).status).toBe(200);
  expect(rpc).toHaveBeenLastCalledWith("task_proposal", {
    operation: "create", family: id, kind: "tasks.create", patch: { title: "TÜV" },
  });
  await revise(post({ command }), route);
  expect(rpc).toHaveBeenLastCalledWith("task_proposal", {
    operation: "revise", proposal: id, kind: "tasks.create", patch: { title: "TÜV" },
  });
  const result = await GET(new Request("https://ordilo.de"), route);
  expect(result.headers.get("cache-control")).toContain("no-store");
  expect(rpc).toHaveBeenLastCalledWith("task_proposal", { operation: "get", proposal: id });
});

it("rejects foreign origins, anonymous callers and injected decision arguments", async () => {
  expect((await decide(post({ decision: "confirm" }, "https://other.invalid"), route)).status).toBe(403);
  expect((await decide(post({ decision: "confirm", command }), route)).status).toBe(400);
  auth.mockResolvedValueOnce({ status: 401, json: {} });
  expect((await decide(post({ decision: "reject" }), route)).status).toBe(401);
  expect(rpc).not.toHaveBeenCalled();
});

it("allows authenticated native calls and forwards only the ID and decision", async () => {
  bearer.mockResolvedValue("native");
  rpc.mockResolvedValueOnce({ data: { error: "CONFLICT" } });
  expect((await decide(post({ decision: "confirm" }, ""), route)).status).toBe(409);
  expect(rpc).toHaveBeenCalledWith("task_proposal", { operation: "confirm", proposal: id });
});

it("prevents v2 IDs falling through to legacy execution and vice versa", async () => {
  expect(chatActionConfirmationSchema.safeParse({
    family_id: id, action_id: "task-v2:" + id, tool_name: "add_task", args: command.values,
  }).success).toBe(false);
  expect((await decide(post({ decision: "confirm" }), { params: Promise.resolve({ id }) })).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
