// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { UnauthorizedError, type OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import type { OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import { GET as resource } from "../../../.well-known/oauth-protected-resource/api/mcp/route";
import { GET as issuer } from "../../../.well-known/oauth-authorization-server/route";
import { GET as consent, POST as approve } from "../authorize/route";
import { POST as token } from "../token/route";
import { POST as mcp } from "../route";
import { sha256 } from "@/lib/mcp/config";

const { insert, rpc, id } = vi.hoisted(() => ({
  insert: vi.fn(), rpc: vi.fn(), id: "660e8400-e29b-41d4-a716-446655440001",
}));
vi.mock("@/lib/supabase/admin", () => ({ createClient: () => ({ rpc, from: () => ({ insert }) }) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({ auth: { getUser: () => ({ data: { user: { id } } }) } }),
}));
vi.mock("@/lib/supabase/resolve-user-family", () => ({
  resolveUserFamily: () => ({ data: { id, name: "Test <Familie>" } }),
}));

const origin = "https://ordilo.example";
const endpoint = new URL(origin + "/api/mcp");
const redirect = "https://assistant.example/callback";
const grant = { binding: id, digest: "a".repeat(64), scopes: ["tasks.read"], clientId: "test", redirectUri: redirect };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ORDILO_MCP_ORIGIN", origin);
  vi.stubEnv("ORDILO_MCP_CLIENTS", JSON.stringify([{ id: "test", name: "Test", redirect }]));
  insert.mockResolvedValue({ error: null });
});
afterEach(() => vi.unstubAllEnvs());

async function route(input: string | URL | Request, init?: RequestInit) {
  const request = new Request(input, init);
  switch (new URL(request.url).pathname) {
    case "/.well-known/oauth-protected-resource/api/mcp": return resource();
    case "/.well-known/oauth-authorization-server": return issuer();
    case "/api/mcp/token": return token(request);
    case "/api/mcp": return mcp(request);
    default: return new Response(null, { status: 404 });
  }
}

it("connects the official SDK through discovery, PKCE, consent and stateless tool calls", async () => {
  let tokens: OAuthTokens | undefined;
  let verifier = "";
  let url = new URL(origin);
  const provider: OAuthClientProvider = {
    redirectUrl: redirect, clientMetadata: { redirect_uris: [redirect], token_endpoint_auth_method: "none" },
    clientInformation: () => ({ client_id: "test", issuer: origin }),
    tokens: () => tokens, saveTokens: value => { tokens = value; },
    codeVerifier: () => verifier, saveCodeVerifier: value => { verifier = value; },
    redirectToAuthorization: value => { url = value; }, state: () => "state",
  };
  rpc.mockImplementation((name, args) => {
    if (name === "exchange_mcp_code") {
      expect(args.code_digest).toBe(insert.mock.calls[0][0].code_hash);
      expect(args.verifier_challenge).toBe(url.searchParams.get("code_challenge"));
      return { data: ["tasks.read"] };
    }
    if (name === "resolve_mcp_token") {
      expect(args.access_digest).toBe(sha256(tokens!.access_token));
      return { data: grant };
    }
    expect(name).toBe("channel_tasks");
    expect(args.binding).toBe(id);
    return { data: { tasks: [], nextOffset: null } };
  });
  const connect = () => new StreamableHTTPClientTransport(endpoint, { authProvider: provider, fetch: route });
  const transport = connect();
  const client = new Client({ name: "local-test", version: "1" });
  await expect(client.connect(transport)).rejects.toBeInstanceOf(UnauthorizedError);
  expect(url.pathname).toBe("/api/mcp/authorize");
  expect(await (await consent(new Request(url))).text()).toContain("Test &lt;Familie&gt;");
  expect(insert).not.toHaveBeenCalled();
  const decision = (choice: string) => approve(new Request(url, {
    method: "POST", headers: { origin }, body: new URLSearchParams({ actor: id, family: id, choice }),
  }));
  expect((await decision("deny")).headers.get("location")).toContain("access_denied");
  expect(insert).not.toHaveBeenCalled();
  const location = new URL((await decision("allow")).headers.get("location")!);
  expect(insert.mock.calls[0][0].scopes).toEqual(["tasks.read"]);
  expect(location.searchParams.get("state")).toBe("state");
  await transport.finishAuth(location.searchParams.get("code")!);
  const connected = new Client({ name: "local-test", version: "1" });
  await connected.connect(connect());
  expect((await connected.listTools()).tools.map(t => t.name)).toEqual(["tasks_list", "tasks_get"]);
  expect((await connected.callTool({ name: "tasks_list", arguments: {} })).structuredContent).toEqual({ tasks: [], nextOffset: null });
  await connected.close();
});

it("rejects foreign origins, cookie-only calls, unregistered redirects and unknown tokens", async () => {
  expect((await mcp(new Request(endpoint, { headers: { origin: redirect } }))).status).toBe(403);
  expect((await mcp(new Request(endpoint, { headers: { cookie: "session=example" } }))).status).toBe(401);
  rpc.mockResolvedValue({ data: null });
  expect((await mcp(new Request(endpoint, { headers: { authorization: "Bearer " + "x".repeat(43) } }))).status).toBe(401);
  const params = new URLSearchParams({
    response_type: "code", client_id: "test", redirect_uri: redirect + "/other",
    code_challenge_method: "S256", code_challenge: "a".repeat(43), resource: endpoint.href,
  });
  expect((await consent(new Request(endpoint + "/authorize?" + params))).status).toBe(400);
  vi.stubEnv("ORDILO_MCP_CLIENTS", "");
  expect((await mcp(new Request(endpoint))).status).toBe(404);
});
