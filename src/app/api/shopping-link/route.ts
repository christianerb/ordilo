import { z } from "zod";
import { guestCart } from "@/lib/week/links";
import { Denied, Conflict } from "@/lib/week/store";
import { createClient } from "@/lib/supabase/admin";
const change = z.strictObject({ id: z.uuid(), item: z.string().regex(/^[a-f0-9]{64}$/) });
const body = z.strictObject({ token: z.string().regex(/^[a-f0-9]{64}$/), change: change.optional() });
const json = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
    },
  });
export async function POST(request: Request) {
  if (
    request.headers.get("origin") !== new URL(request.url).origin ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return json({}, 403);
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({}, 400);
  try {
    return json(await guestCart(createClient(), parsed.data.token, parsed.data.change));
  } catch (e) {
    return json({}, e instanceof Denied ? 403 : e instanceof Conflict ? 409 : 503);
  }
}
