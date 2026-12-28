import { z } from "zod";
import { requireUser } from "@/lib/auth/require-user";
import { createClient } from "@/lib/supabase/admin";
import { phoneConfig, phoneLabel, snapshot } from "@/lib/personal-sources/iphone";
import { safeTitle } from "@/lib/personal-sources/read";
import { seal } from "@/lib/whatsapp/config";

const change = z.union([
  z.strictObject({ binding: z.uuid(), operation: z.literal("check"), device: z.uuid() }),
  z.strictObject({ binding: z.uuid(), operation: z.literal("stop"), device: z.uuid().optional() }),
  z.strictObject({ binding: z.uuid(), operation: z.enum(["start","refresh"]), device: z.uuid(), data: snapshot }),
]);
const failure = (status: number) => Response.json({ error: "Kalender nicht verfügbar." }, { status });

export async function POST(request: Request) {
  if (!/^Bearer \S+$/i.test(request.headers.get("authorization") ?? "")) return failure(401);
  const auth = await requireUser();
  if (auth.status) return failure(401);
  const parsed = change.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return failure(400);
  const { binding, operation, device } = parsed.data;
  let sealed: string | undefined;
  if ("data" in parsed.data) {
    const config = phoneConfig();
    if (!config) return failure(503);
    const data = parsed.data.data;
    const synced = Date.now();
    if (Date.parse(data.from) > synced || Date.parse(data.until) <= synced) return failure(400);
    const events = data.events.map(e => ({ ...e, title: safeTitle(e.title) }));
    sealed = seal(config, phoneLabel(auth.user.id, binding), { data: { ...data, events }, synced });
    if (sealed.length > 32768) return failure(413);
  }
  const { data, error } = await createClient().rpc("wa_apple_snapshot", {
    p_actor: auth.user.id, p_binding: binding, p_operation: operation, p_device: device, p_sealed: sealed,
  });
  if (error || !data) return failure(error ? 503 : 403);
  return Response.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
}
