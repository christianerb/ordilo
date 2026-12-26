// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/connections/sources/route";
import { GET as callback } from "@/app/api/connections/sources/[source]/route";
import { open } from "@/lib/whatsapp/config";
import { authorize, exchange, grantLabel, provider, verifyState } from "../oauth";

const actor = randomUUID(), binding = randomUUID(), key = randomBytes(32).toString("hex");
const rpc = vi.fn();
const origin = "https://ordilo.example";

vi.mock("@/lib/auth/require-user", () => ({ requireUser: async () => ({ user: { id: actor }, status: null }) }));
vi.mock("@/lib/supabase/admin", () => ({ createClient: () => ({ rpc }) }));

beforeEach(() => {
  vi.stubEnv("ORDILO_CONNECT_KEY", key);
  vi.stubEnv("ORDILO_CONNECT_ORIGIN", origin);
  for (const service of ["GOOGLE", "MICROSOFT"]) {
    vi.stubEnv("ORDILO_" + service + "_CLIENT_ID", "test-id");
    vi.stubEnv("ORDILO_" + service + "_CLIENT_SECRET", randomUUID());
  }
  rpc.mockResolvedValue({ data: { linked: [] } });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); vi.useRealTimers(); });

it.each([
  ["gmail", "gmail.metadata"], ["google-calendar", "calendar.events.readonly"],
  ["outlook", "Mail.ReadBasic"], ["outlook-calendar", "Calendars.ReadBasic"],
] as const)("asks for just one read scope for %s", (source, scope) => {
  const config = provider(source)!;
  const start = authorize(config, actor, binding);
  const url = new URL(start.url);
  expect(url.searchParams.get("scope")?.replace("offline_access ", "").split(" ")).toHaveLength(1);
  expect(url.searchParams.get("scope")).toContain(scope);
  expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  expect(url.searchParams.get("redirect_uri")).toBe(origin + "/api/connections/sources/" + source);
  expect(start.url).not.toContain(config.secret);
  expect(start.url).not.toContain(actor);
  expect(verifyState(config, start.cookie, start.challenge, actor).binding).toBe(binding);
  expect(() => verifyState(config, start.cookie, randomUUID(), actor)).toThrow();
  expect(() => verifyState(config, start.cookie, start.challenge, randomUUID())).toThrow();
  expect(() => verifyState({ ...config, source: source === "gmail" ? "outlook" : "gmail" }, start.cookie, start.challenge, actor)).toThrow();
});

it("expires the browser link and refuses a callback on an untrusted origin", async () => {
  vi.useFakeTimers();
  const config = provider("gmail")!;
  const start = authorize(config, actor, binding);
  vi.advanceTimersByTime(600001);
  expect(() => verifyState(config, start.cookie, start.challenge, actor)).toThrow();
  const other = await POST(new Request(origin + "/api/connections/sources", { method: "POST",
    headers: { origin: "https://other.example" } }));
  expect(other.status).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
});

it("links a verified callback once with encrypted, connection-bound refresh data", async () => {
  const begin = await POST(new Request(origin + "/api/connections/sources", {
    method: "POST", headers: { origin }, body: JSON.stringify({ binding, source: "gmail", operation: "begin" }),
  }));
  const { url } = await begin.json();
  const state = new URL(url).searchParams.get("state");
  const cookie = begin.headers.get("set-cookie")!;
  expect(cookie).toMatch(/HttpOnly/);
  const refresh = randomUUID();
  const mock = vi.fn(async () => Response.json({ access_token: randomUUID(), refresh_token: refresh, token_type: "Bearer" }));
  vi.stubGlobal("fetch", mock);
  const response = await callback(new NextRequest(origin + "/api/connections/sources/gmail?code=test&state=" + state,
    { headers: { cookie: cookie.split(";")[0] } }), { params: Promise.resolve({ source: "gmail" }) });
  expect(response.headers.get("location")).toContain("sourceResult=linked");
  expect(mock).toHaveBeenCalledWith("https://oauth2.googleapis.com/token", expect.objectContaining({ redirect: "error" }));
  const args = rpc.mock.calls.at(-1)![1];
  expect(args).toMatchObject({ p_actor: actor, p_operation: "finish", p_challenge: state, p_binding: binding });
  expect(JSON.stringify(args)).not.toContain(refresh);
  expect(open({ key }, grantLabel(actor, binding, "gmail"), args.p_sealed)).toEqual({ refresh });
  expect(() => open({ key }, grantLabel(actor, randomUUID(), "gmail"), args.p_sealed)).toThrow();
});

it("fails closed if a provider returns the wrong scope", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ access_token: randomUUID(), token_type: "Bearer", scope: "Mail.ReadBasic" }));
  await expect(exchange(provider("outlook-calendar")!, { refresh: randomUUID() })).rejects.toThrow("Missing scope");
});
