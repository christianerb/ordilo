import { randomBytes } from "node:crypto";
import { z } from "zod";
import { requireUser } from "@/lib/auth/require-user";
import { createClient, getBearerToken } from "@/lib/supabase/server";
import { digest, whatsappConfig } from "@/lib/whatsapp/config";

export async function POST(request: Request) {
  const config = whatsappConfig();
  if (!config) return new Response(null, { status: 404 });
  if (!await getBearerToken() && request.headers.get("origin") !== new URL(request.url).origin) {
    return new Response(null, { status: 403 });
  }
  const auth = await requireUser();
  if (auth.status) return Response.json(auth.json, { status: auth.status });
  const form = z.strictObject({ familyId: z.uuid() }).safeParse(await request.json().catch(() => null));
  if (!form.success) return new Response(null, { status: 400 });
  const code = randomBytes(24).toString("base64url");
  const { data, error } = await (await createClient()).rpc("wa_request_link", {
    f: form.data.familyId, code_digest: digest(config, "link", code),
  });
  if (error || !data) return new Response(null, { status: error ? 503 : 403 });
  return Response.json({ url: "https://wa.me/" + config.number + "?text=Ordilo%20" + code },
    { headers: { "Cache-Control": "no-store" } });
}
