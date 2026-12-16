import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { externalTaskWriteSchema, proposalIdSchema, scopesSchema, taskGetSchema, taskListSchema } from "@ordilo/action-contract";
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

  const originUrl = settings.origin;
  const server = new McpServer({ name: "ordilo", version: "1.0.0" });
  async function call(command: unknown) {
    const result = await invokeChannelTask(backend, { binding, digest, provider: "mcp" }, command);
    const pending = proposalIdSchema.safeParse(result.proposalId);
    const output = pending.success ? {
      ...result,
      reviewUrl: originUrl + "/api/mcp/review/task-v2:" + pending.data,
      message: "Vorschlag erstellt. Bitte in Ordilo prüfen und bestätigen. Die Aufgabe wurde noch nicht geändert.",
    } : result;
    return {
      isError: Boolean(result.error),
      content: [{ type: "text" as const, text: JSON.stringify(output) }],
      structuredContent: output,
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
  if (scopes.includes("tasks.propose")) {
    const hints = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
    const [create, update] = externalTaskWriteSchema.options;
    server.registerTool("tasks_propose_create", {
      description: "Eine Aufgabe vorschlagen. Zeige den Ordilo-Link zur Bestätigung.",
      inputSchema: create.shape.values, annotations: hints,
    }, values => call({ action: "tasks.create", values }));
    if (scopes.includes("tasks.read")) {
      server.registerTool("tasks_propose_update", {
        description: "Einen neuen Titel oder eine neue Frist vorschlagen. null entfernt die Frist. Bestätigung über den Ordilo-Link.",
        inputSchema: z.strictObject({ id: z.uuid(), values: update.shape.values }), annotations: hints,
      }, input => call({ action: "tasks.update", ...input }));
      server.registerTool("tasks_propose_complete", {
        description: "Vorschlagen, eine Aufgabe zu erledigen. Bestätigung über den Ordilo-Link.",
        inputSchema: taskGetSchema, annotations: hints,
      }, input => call({ action: "tasks.complete", ...input }));
    }
    server.registerTool("proposal_status", {
      description: "Status eines eigenen Vorschlags prüfen. Nur completed bedeutet, dass die Änderung gespeichert ist.",
      inputSchema: z.strictObject({ proposalId: z.string().max(64) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    }, input => call({ action: "proposal_status", ...input }));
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
