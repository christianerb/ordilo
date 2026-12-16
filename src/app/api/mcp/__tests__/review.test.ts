import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { GET, POST } from "../review/[id]/route";

const { rpc, getUser } = vi.hoisted(() => ({ rpc: vi.fn(), getUser: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => ({ auth: { getUser }, rpc }) }));
const origin = "https://ordilo.example";
const id = "660e8400-e29b-41d4-a716-446655440001";
const proposalId = "task-v2:" + id;
const params = Promise.resolve({ id: proposalId });
const url = origin + "/api/mcp/review/" + proposalId;
const redirect = "https://assistant.example/callback";
const source = { client: "Test", family: "Test", clientId: "test", redirect, resource: origin + "/api/mcp" };
function post(values: Record<string, string>, from = origin) {
  return POST(new Request(url, {
    method: "POST", headers: { origin: from, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(values).toString(),
  }), { params });
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ORDILO_MCP_ORIGIN", origin);
  vi.stubEnv("ORDILO_MCP_CLIENTS", JSON.stringify([{ name: "Test", id: "test", redirect }]));
  getUser.mockResolvedValue({ data: { user: { id } } });
});
afterEach(() => vi.unstubAllEnvs());

it("renders an escaped, read-only before/after preview for the owner", async () => {
  rpc.mockResolvedValueOnce({ data: source }).mockResolvedValueOnce({ data: {
    state: "pending", expiresAt: "2030-01-01T10:00:00Z", proposalId, id, action: "tasks.update",
    values: { title: "<b>new</b>", due_date: null },
    before: { title: "Alt", due_date: "2029-12-01", status: "open", recurrence: "none", assigned_to: null, description: "private" },
  } });
  const result = await GET(new Request(url), { params });
  const html = await result.text();
  expect(html).toContain("&lt;b&gt;new&lt;/b&gt;");
  expect(html).toContain("01.12.2029");
  expect(html).toContain("Keine Frist");
  expect(html).not.toContain("private");
  expect(result.headers.get("cache-control")).toBe("no-store");
  expect(rpc).toHaveBeenLastCalledWith("task_proposal", { operation: "get", proposal: id });
});

it("refuses other origins, argument overrides and missing connections", async () => {
  expect((await post({ decision: "confirm" }, redirect)).status).toBe(404);
  expect((await post({ decision: "confirm", title: "other" })).status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValueOnce({ data: null });
  expect((await post({ decision: "confirm" })).status).toBe(404);
  expect(rpc).toHaveBeenCalledTimes(1);
});

it("requires a real Ordilo session even with a valid link", async () => {
  getUser.mockResolvedValue({ data: { user: null } });
  expect(await (await post({ decision: "confirm" })).text()).toContain("Anmelden");
  expect(rpc).not.toHaveBeenCalled();
});

it("only confirms the server proposal and only reports a committed result", async () => {
  rpc.mockResolvedValueOnce({ data: source }).mockResolvedValueOnce({ data: { state: "completed", taskId: id } });
  expect(await (await post({ decision: "confirm" })).text()).toContain("Gespeichert");
  expect(rpc).toHaveBeenLastCalledWith("task_proposal", { operation: "confirm", proposal: id });
});
