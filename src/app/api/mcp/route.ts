import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { scopesSchema, taskGetSchema, taskListSchema } from "@ordilo/action-contract";
import { createClient } from "@/lib/supabase/admin";
import { invokeChannelTask } from "@/lib/channels/tasks";
import { config, disabled, noStore, sha256 } from "@/lib/mcp/config";

const grant = z.object({
  binding: z.uuid(), digest: z.string().regex(/^[a-f0-9]{64}$/), scopes: scopesSchema,
  clientId: z.string(), redirectUri: z.string(),
});

export async function POST(request: Request) {
  const settings = config();
  if (!settings) return disabled();
  const origin = request.headers.get("origin");
  if (origin && origin !== settings.origin) return new Response(null, { status: 403 });
  const challenge = () => new Response(null, { status: 401, headers: {
    ...noStore, "WWW-Authenticate": `Bearer resource_metadata="${settings.origin}/.well-known/oauth-protected-resource/api/mcp"`,
  } });
  const bearer = /^Bearer ([\w-]{43})$/i.exec(request.headers.get("authorization") ?? "");
  if (!bearer) return challenge();
  const backend = createClient();
  const auth = await backend.rpc("resolve_mcp_token", {
    access_digest: sha256(bearer[1]), audience: settings.resource,
  });
  if (auth.error) return new Response(null, { status: 503 });
  const verified = grant.safeParse(auth.data);
  if (!verified.success) return challenge();
  const { binding, digest, scopes, clientId, redirectUri } = verified.data;
  if (!settings.registered.some(c => c.id === clientId && c.redirect === redirectUri)) return challenge();

  const server = new McpServer({ name: "ordilo", version: "1.0.0" });
  async function call(command: unknown) {
    const result = await invokeChannelTask(backend, { binding, digest, provider: "mcp" }, command);
    return {
      isError: Boolean(result.error),
      content: [{ type: "text" as const, text: JSON.stringify(result) }],
      structuredContent: result,
    };
  }
  if (scopes.includes("tasks.read")) {
    server.registerTool("tasks_list", {
      description: "Bestätigte Aufgaben der Familie nach Status und Frist auflisten. Standardmäßig offene Aufgaben.",
      inputSchema: taskListSchema, annotations: { readOnlyHint: true, openWorldHint: false },
    }, input => call({ action: "tasks.list", input }));
    server.registerTool("tasks_get", {
      description: "Eine Aufgabe anhand ihrer ID abrufen.",
      inputSchema: taskGetSchema, annotations: { readOnlyHint: true, openWorldHint: false },
    }, input => call({ action: "tasks.get", input }));
  }
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    const response = await transport.handleRequest(request);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } finally {
    await server.close();
  }
}
