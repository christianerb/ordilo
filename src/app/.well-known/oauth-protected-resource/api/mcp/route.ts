import { config, disabled, scopes } from "@/lib/mcp/config";

export function GET() {
  const settings = config();
  if (!settings) return disabled();
  return Response.json({
    resource: settings.resource, authorization_servers: [settings.origin],
    bearer_methods_supported: ["header"], scopes_supported: scopes,
  });
}
