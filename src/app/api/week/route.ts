import { z } from "zod";
import { getBearerToken } from "@/lib/supabase/server";
import { createClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/auth/require-user";
import { berlinDay } from "@/lib/berlin-date";
import { apply, command } from "@/lib/week/actions";
import { weekView } from "@/lib/week/view";
import { schedule } from "@/lib/week/schedule";
import { Conflict, Denied, readWeek, saveWeek } from "@/lib/week/store";
import { WeekError } from "@/lib/week/model";

export const dynamic = "force-dynamic";
const query = z.strictObject({
  family: z.uuid().toLowerCase(),
  start: z.iso
    .date()
    .refine((d) => d >= "2000-01-01" && d < "2100-01-01")
    .optional(),
});
const write = query.extend({
  id: z.uuid(),
  expected: z.uuid().nullable(),
  legacy: z.uuid().nullable(),
  command: z.union([
    command,
    z.strictObject({
      type: z.literal("checkout"),
      tickets: z
        .array(z.string().regex(/^[a-f0-9]{64}$/))
        .min(1)
        .max(60),
    }),
  ]),
});
function isEdit(input:z.infer<typeof query>): input is z.infer<typeof write> {
  return "command" in input;
}
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
async function run(request: Request, edit: boolean) {
  if (edit && !(await getBearerToken()) && request.headers.get("origin") !== new URL(request.url).origin)
    return json({ error: "Diese Anfrage ist nicht erlaubt." }, 403);
  const auth = await requireUser();
  if (auth.status) return json(auth.json, auth.status);
  const parsed = edit
    ? write.safeParse(await request.json().catch(() => null))
    : query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return json({ error: "Bitte prüfe deine Eingaben." }, 400);
  const input = parsed.data;
  const update = isEdit(input) ? input : undefined;
  try {
    const actor = auth.user.id,
      db = createClient(),
      access = { actor, family: input.family };
    const today = berlinDay(),
      start = input.start ?? today;
    const operation = update ? "web:" + update.id : undefined;
    const snapshot = await readWeek(db, access, operation);
    if (
      update &&
      !snapshot.duplicate &&
      (snapshot.revision !== update.expected || snapshot.legacy !== update.legacy)
    )
      throw new Conflict();
    const ctx = {
      ...(await schedule(db, input.family, start, true)),
      start,
      today,
      actor,
      id: update?.id ?? "",
    };
    if (!update || snapshot.duplicate) return json(weekView(snapshot, ctx));
    let cmd = update.command;
    if (cmd.type === "checkout") {
      const list = weekView(snapshot, ctx).cart.list;
      const items = cmd.tickets.map((ticket) => {
        const item = list.find((row) => row.ticket === ticket);
        if (!item) throw new Conflict();
        return { name: item.name, amount: item.amount, unit: item.unit };
      });
      cmd = { type: "buy", items };
    }
    if ((cmd.type === "recipe" || cmd.type === "receipt") && cmd.value.document) {
      const owned = await db
        .from("documents")
        .select("id")
        .eq("family_id", access.family)
        .eq("id", cmd.value.document)
        .eq("uploaded_by", actor)
        .in("status", ["confirmed", "analyzed"])
        .maybeSingle();
      if (owned.error || !owned.data) throw new Denied();
    }
    const notice = apply(snapshot.plan, cmd, ctx);
    const saved = await saveWeek(db, access, snapshot, operation!);
    return json(weekView(saved, ctx, notice));
  } catch (e) {
    if (e instanceof WeekError)
      return json({ error: e.message }, e instanceof Denied ? 403 : e instanceof Conflict ? 409 : 422);
    return json({ error: "Die Familienwoche ist gerade nicht erreichbar." }, 503);
  }
}
export const GET = (request: Request) => run(request, false);
export const POST = (request: Request) => run(request, true);
