import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/admin";
import { authorize, provider } from "@/lib/personal-sources/oauth";
import { sourceId } from "@/lib/personal-sources/catalog";

const change = z.object({
  binding: z.uuid(), source: sourceId, operation: z.enum(["begin", "disconnect"]),
});
const failure = (status: number) => Response.json({ error: "Verbindung nicht verfügbar." }, { status });
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const auth = await requireUser();
  if (auth.status) return failure(401);
  const url = new URL(request.url);
  const binding = z.uuid().safeParse(url.searchParams.get("binding"));
  if (!binding.success) return failure(400);
  const { data, error } = await createClient().rpc("wa_source_edit", {
    p_binding: binding.data, p_actor: auth.user.id, p_operation: "list",
  });
  if (error) return failure(503);
  const available = data ? sourceId.options.filter(id => provider(id)?.origin === url.origin) : [];
  return Response.json({ linked: data?.linked.filter(id => sourceId.safeParse(id).success) ?? [], available }, { headers });
}

export async function POST(request: Request) {
  const origin = new URL(request.url).origin;
  if (request.headers.get("origin") !== origin) return failure(403);
  const auth = await requireUser();
  if (auth.status) return failure(401);
  const parsed = change.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return failure(400);
  const { binding, source, operation } = parsed.data;
  const config = provider(source);
  const start = operation === "begin" && config?.origin === origin
    ? authorize(config, auth.user.id, binding) : null;
  if (operation === "begin" && !start) return failure(503);
  const { data, error } = await createClient().rpc("wa_source_edit", {
    p_actor: auth.user.id, p_binding: binding, p_source: source, p_operation: operation,
    p_challenge: start?.challenge,
  });
  if (error || !data) return failure(error ? 503 : 403);
  if (!start) return Response.json({ linked: data.linked.filter(id => sourceId.safeParse(id).success) }, { headers });
  const result = NextResponse.json({ url: start.url }, { headers });
  result.cookies.set("__Host-ordilo-source", start.cookie, {
    secure: true, httpOnly: true, sameSite: "lax", path: "/", maxAge: 600,
  });
  return result;
}
