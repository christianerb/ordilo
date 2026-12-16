import { whatsappConfig } from "@/lib/whatsapp/config";
import { z } from "zod";
import { connectionChange, connectionListSchema } from "@ordilo/action-contract";
import { requireUser } from "@/lib/auth/require-user";
import { createClient, getBearerToken } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

function failure(status: number) {
  return Response.json({ error: "Verbindungen konnten nicht geladen oder geändert werden." }, { status });
}

async function manage(args: Database["public"]["Functions"]["manage_channels"]["Args"]) {
  const auth = await requireUser();
  if (auth.status) return Response.json(auth.json, { status: auth.status });
  const { data, error } = await (await createClient()).rpc("manage_channels", args);
  if (error || !data) return failure(500);
  if (data.error) return failure(data.error === "NOT_FOUND" ? 404 : data.error === "CONFLICT" ? 409 : 400);
  const parsed = connectionListSchema.safeParse(data);
  if (!parsed.success) return failure(500);
  return Response.json({ ...parsed.data, whatsappEnabled: Boolean(whatsappConfig()) }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
  const family = z.uuid().safeParse(new URL(request.url).searchParams.get("familyId"));
  return family.success ? manage({ family: family.data }) : failure(400);
}

export async function POST(request: Request) {
  if (!await getBearerToken() && request.headers.get("origin") !== new URL(request.url).origin) return failure(403);
  const parsed = connectionChange.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return failure(400);
  const change = parsed.data;
  return manage({
    family: change.familyId, operation: change.operation, connection_id: change.id,
    scopes: change.operation === "allow" ? change.scopes : [],
  });
}
