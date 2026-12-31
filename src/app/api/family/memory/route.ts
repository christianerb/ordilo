import { attributeNotes } from "@/lib/family-memory/note-sources";
import { detailSchema } from "@/lib/agent/personal-details";
import { maxNotes } from "@/lib/family-memory/limits";
import { z } from "zod";
import { requireUser } from "@/lib/auth/require-user";
import { createClient as createServerClient, getBearerToken } from "@/lib/supabase/server";
import {
  applyFamilyMemoryPatch,
  loadFamilyMemory,
  saveFamilyMemory,
  serializeFamilyMemoryForClient,
} from "@/lib/family-memory/store";

const patchBodySchema = z.strictObject({
  familyId: z.uuid(),
  expectedRevision: z.uuid().nullable().optional(),
  action: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("add_note"), note: z.string().trim().min(1).max(160) }),
    z.strictObject({ kind: z.literal("remove_note"), index: z.number().int().min(0).max(maxNotes - 1) }),
    z.strictObject({
      kind: z.literal("remove_detail"),
      memberId: z.uuid(),
      category: detailSchema.shape.category.nullable().optional(),
      detailKind: z.enum(["role", "routine", "preference", "event", "friend", "hobby"]),
      value: z.string().min(1).max(120),
    }),
    z.strictObject({ kind: z.literal("remove_school"), memberId: z.uuid() }),
    z.strictObject({ kind: z.literal("remove_plan"), memberId: z.uuid(), event: z.string().regex(/^[a-f0-9]{64}$/) }),
    z.strictObject({ kind: z.literal("clear_all") }),
  ]),
});

const NO_STORE = { headers: { "Cache-Control": "private, no-store" } };

export async function GET(request: Request): Promise<Response> {
  const auth = await requireUser();
  if (auth.status) return Response.json(auth.json, { status: auth.status });

  const url = new URL(request.url);
  const rawFamilyId = url.searchParams.get("familyId") ?? url.searchParams.get("family_id");
  const parsedId = z.uuid().safeParse(rawFamilyId);
  if (!parsedId.success) {
    return Response.json({ error: "Bitte wähle deine Familie." }, { status: 400 });
  }
  const familyId = parsedId.data;

  const serverClient = await createServerClient();
  const [{ data: membership }, { data: members }] = await Promise.all([
    serverClient
      .from("family_memberships")
      .select("role")
      .eq("family_id", familyId)
      .eq("user_id", auth.user.id)
      .maybeSingle(),
    serverClient
      .from("family_members")
      .select("id, name, role")
      .eq("family_id", familyId)
      .order("created_at", { ascending: true }),
  ]);

  if (!membership) {
    return Response.json({ error: "Kein Zugriff auf diese Familie." }, { status: 403 });
  }

  const loaded = await loadFamilyMemory(serverClient, familyId);
  const canEdit = membership.role === "owner" || membership.role === "adult";
  return Response.json(
    {
      configured: loaded.configured,
      revision: loaded.revision,
      canEdit,
      ...serializeFamilyMemoryForClient(loaded.memory, members ?? []),
    },
    NO_STORE,
  );
}

export async function PATCH(request: Request): Promise<Response> {
  if (!(await getBearerToken()) && request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ error: "Ungültige Anfrage." }, { status: 403 });
  }

  const auth = await requireUser();
  if (auth.status) return Response.json(auth.json, { status: auth.status });

  const parsed = patchBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Bitte prüfe deine Eingabe." }, { status: 400 });
  }
  const { familyId, expectedRevision, action } = parsed.data;

  const serverClient = await createServerClient();
  const [{ data: membership }, { data: members }] = await Promise.all([
    serverClient
      .from("family_memberships")
      .select("role")
      .eq("family_id", familyId)
      .eq("user_id", auth.user.id)
      .maybeSingle(),
    serverClient
      .from("family_members")
      .select("id, name, role")
      .eq("family_id", familyId)
      .order("created_at", { ascending: true }),
  ]);

  if (!membership || (membership.role !== "owner" && membership.role !== "adult")) {
    return Response.json({ error: "Nur Erwachsene können das Familiengedächtnis ändern." }, { status: 403 });
  }

  const loaded = await loadFamilyMemory(serverClient, familyId);
  if (!loaded.configured) {
    return Response.json({ error: "Das Familiengedächtnis ist gerade nicht eingerichtet." }, { status: 503 });
  }
  if ((action.kind === "clear_all" || expectedRevision !== undefined) && expectedRevision !== loaded.revision) {
    return Response.json(
      { error: "Das Familiengedächtnis wurde gerade geändert. Bitte lade die Ansicht neu." },
      { status: 409 },
    );
  }

  const patched = applyFamilyMemoryPatch(loaded.memory, action);
  if (!patched.ok) {
    return Response.json({ error: patched.error }, { status: 400 });
  }

  const attributed = attributeNotes(loaded.memory, patched.next, auth.user.id, new Date());
  const saved = await saveFamilyMemory(serverClient, familyId, attributed, loaded.revision);
  if (!saved.ok) {
    const status = saved.reason === "conflict" ? 409 : saved.reason === "too_large" ? 400 : 500;
    const error =
      saved.reason === "conflict"
        ? "Das Familiengedächtnis wurde gerade geändert. Bitte lade die Ansicht neu."
        : saved.reason === "too_large"
          ? "Das Familiengedächtnis ist voll. Lösche bitte zuerst ältere Einträge."
          : "Änderung konnte nicht gespeichert werden.";
    return Response.json({ error }, { status });
  }

  return Response.json(
    {
      configured: true,
      revision: saved.revision,
      canEdit: true,
      ...serializeFamilyMemoryForClient(saved.memory, members ?? []),
    },
    NO_STORE,
  );
}
