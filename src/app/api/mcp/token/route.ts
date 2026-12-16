import { createHash, createHmac } from "node:crypto";
import { z } from "zod";
import { config, disabled, noStore, randomCredential, sha256 } from "@/lib/mcp/config";
import { createClient } from "@/lib/supabase/admin";

const schema = z.strictObject({
  grant_type: z.literal("authorization_code"), code: z.string().regex(/^[\w-]{43}$/),
  redirect_uri: z.string(), client_id: z.string(), resource: z.string(),
  code_verifier: z.string().regex(/^[\w.~-]{43,128}$/),
});
function failure(error: string) {
  return Response.json({ error }, { status: 400, headers: noStore });
}

export async function POST(request: Request) {
  const settings = config();
  if (!settings) return disabled();
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded") ||
      request.headers.has("authorization")) return failure("invalid_request");
  const form = new URLSearchParams(await request.text());
  if ([...form.keys()].some(k => form.getAll(k).length !== 1)) return failure("invalid_request");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return failure("invalid_request");
  const q = parsed.data;
  if (settings.resource !== q.resource) return failure("invalid_target");
  if (!settings.registered.some(c => c.id === q.client_id && c.redirect === q.redirect_uri)) return failure("invalid_grant");
  const token = randomCredential();
  const { data, error } = await createClient().rpc("exchange_mcp_code", {
    client_name: q.client_id, callback_uri: q.redirect_uri, audience: q.resource,
    code_digest: sha256(q.code), access_digest: sha256(token),
    verifier_challenge: createHash("sha256").update(q.code_verifier).digest("base64url"),
    subject_digest: createHmac("sha256", token).update(q.client_id).digest("hex"),
  });
  if (error || !data?.length) return failure("invalid_grant");
  return Response.json({ access_token: token, token_type: "Bearer", expires_in: 3600, scope: data.join(" ") },
    { headers: noStore });
}
