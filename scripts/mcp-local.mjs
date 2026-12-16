// Run only with a disposable local Supabase stack and a local Next.js server.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";

const env = process.env;
const origin = env.ORDILO_MCP_ORIGIN;
const database = env.NEXT_PUBLIC_SUPABASE_URL;
for (const value of [origin, database]) assert.match(value, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const admin = createClient(database, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const cookies = new Map();
const session = createServerClient(database, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
  cookies: {
    getAll: () => Array.from(cookies, ([name, value]) => ({ name, value })),
    setAll: entries => entries.forEach(({ name, value }) => cookies.set(name, value)),
  },
});
const login = { email: randomUUID() + "@example.com", password: randomUUID() };
const { data: { user }, error } = await admin.auth.admin.createUser({ ...login, email_confirm: true });
assert.ifError(error);
const family = randomUUID();
try {
  assert.ifError((await admin.from("families").insert({ id: family, name: "Test", created_by: user.id })).error);
  assert.ifError((await admin.from("family_memberships").upsert({
    family_id: family, user_id: user.id, role: "owner",
  }, { onConflict: "family_id,user_id" })).error);
  assert.ifError((await admin.from("tasks").insert({ family_id: family, title: "Test", confirmed: true, description: "private" })).error);
  assert.ifError((await session.auth.signInWithPassword(login)).error);
  const cookie = Array.from(cookies, ([name, value]) => name + "=" + value).join("; ");
  let verifier, credentials, url;
  const redirect = "http://127.0.0.1:49189/callback";
  const provider = {
    redirectUrl: redirect, clientMetadata: { redirect_uris: [redirect], token_endpoint_auth_method: "none" },
    clientInformation: () => ({ client_id: "test", issuer: origin }),
    tokens: () => credentials, saveTokens: value => { credentials = value; },
    codeVerifier: () => verifier, saveCodeVerifier: value => { verifier = value; },
    redirectToAuthorization: value => { url = value; }, state: () => "local",
  };
  const endpoint = new URL("/api/mcp", origin);
  const transport = () => new StreamableHTTPClientTransport(endpoint, { authProvider: provider });
  const client = () => new Client({ name: "ordilo-local", version: "1" });
  const initial = transport();
  await assert.rejects(client().connect(initial), UnauthorizedError);
  assert.equal(url.origin, origin);
  const screen = await fetch(url, { headers: { cookie }, redirect: "manual" });
  assert.equal(screen.status, 200);
  assert.ok((await screen.text()).includes('value="allow"'));
  const consent = await fetch(url, {
    method: "POST", redirect: "manual", headers: { origin, cookie },
    body: new URLSearchParams({ choice: "allow", actor: user.id, family }),
  });
  assert.equal(consent.status, 303);
  const callback = new URL(consent.headers.get("location"));
  assert.equal(callback.searchParams.get("state"), "local");
  await initial.finishAuth(callback.searchParams.get("code"));
  const connected = client();
  await connected.connect(transport());
  const call = async (name, args = {}) => {
    const result = await connected.callTool({ name, arguments: args });
    assert.ok(!result.isError, name);
    return result.structuredContent;
  };
  const { tasks } = await call("tasks_list");
  assert.equal(tasks.length, 1);
  assert.deepEqual(Object.keys(tasks[0]).sort(), ["due_date", "id", "status", "title"]);
  assert.deepEqual((await call("tasks_get", { id: tasks[0].id })).task, tasks[0]);
  const { connections } = await (await fetch(origin + "/api/connections?familyId=" + family, { headers: { cookie } })).json();
  const response = await fetch(origin + "/api/connections", {
    method: "POST", headers: { cookie, origin, "Content-Type": "application/json" },
    body: JSON.stringify({ familyId: family, id: connections[0].id, operation: "revoke" }),
  });
  assert.equal(response.status, 200);
  assert.equal((await fetch(endpoint, { method: "POST", headers: { Authorization: "Bearer " + credentials.access_token } })).status, 401);
  await connected.close();
  console.log("Local OAuth, task tools and revocation passed.");
} finally {
  await admin.from("families").delete().eq("id", family);
  await admin.auth.admin.deleteUser(user.id);
}
