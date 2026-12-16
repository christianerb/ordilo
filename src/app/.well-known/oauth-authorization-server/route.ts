import { config, disabled, scopes } from "@/lib/mcp/config";

export function GET() {
  const settings = config();
  if (!settings) return disabled();
  return Response.json({
    issuer: settings.origin,
    authorization_endpoint: settings.resource + "/authorize",
    token_endpoint: settings.resource + "/token",
    response_types_supported: ["code"], grant_types_supported: ["authorization_code"],
    token_endpoint_auth_methods_supported: ["none"], code_challenge_methods_supported: ["S256"],
    scopes_supported: scopes, authorization_response_iss_parameter_supported: true,
  });
}
