import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/admin";
import { seal } from "@/lib/whatsapp/config";
import { exchange, grantLabel, provider, verifyState } from "@/lib/personal-sources/oauth";
import { sourceId } from "@/lib/personal-sources/catalog";

export async function GET(request: NextRequest, { params }: { params: Promise<{ source: string }> }) {
  const source = sourceId.safeParse((await params).source);
  const config = source.success && provider(source.data);
  const url = new URL(request.url);
  if (!config || config.origin !== url.origin) return new Response(null, { status: 404 });
  const destination = new URL("/familie/einstellungen?whatsapp=1#verbindungen", config.origin);
  const finish = (ok: boolean) => {
    destination.searchParams.set("sourceResult", ok ? "linked" : "failed");
    const result = NextResponse.redirect(destination, 303);
    result.headers.set("Cache-Control", "no-store");
    result.headers.set("Referrer-Policy", "no-referrer");
    result.cookies.set("__Host-ordilo-source", "", { secure: true, httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
    return result;
  };
  try {
    const auth = await requireUser();
    const cookie = request.cookies.get("__Host-ordilo-source")?.value;
    const code = url.searchParams.get("code");
    if (auth.status || !cookie || !code || code.length > 8192 || url.searchParams.has("error")) return finish(false);
    const { actor, binding, challenge, verifier } = verifyState(config, cookie, url.searchParams.get("state") ?? "", auth.user.id);
    const tokens = await exchange(config, { code, verifier });
    if (!tokens.refresh_token) return finish(false);
    const { data, error } = await createClient().rpc("wa_source_edit", {
      p_actor: actor, p_binding: binding, p_source: config.source, p_operation: "finish", p_challenge: challenge,
      p_sealed: seal(config, grantLabel(actor, binding, config.source), { refresh: tokens.refresh_token }),
    });
    return finish(!error && Boolean(data));
  } catch {
    // Never log a provider response, authorization code, cookie or grant.
    return finish(false);
  }
}
