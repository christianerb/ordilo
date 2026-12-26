import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { openFamilyMemory, resolveFamilyMemoryKey } from "@/lib/family-memory/store";
import { open, seal } from "@/lib/whatsapp/config";
import { emptyPlan, planner, WeekError, type Planner } from "./model";
import { parseFood } from "./food";

export type Db = SupabaseClient<Database>;
export type Access = { family: string; actor: string; channel?: { job: number; claim: string } };
export class Denied extends WeekError {
  constructor() {
    super("Kein Zugriff auf diese Familienwoche.");
  }
}
export class Conflict extends WeekError {
  constructor() {
    super("Euer Plan hat sich geändert. Bitte prüfe den neuen Stand.");
  }
}
type Row = NonNullable<Database["public"]["Functions"]["family_week"]["Returns"]>;
export type Snapshot = { plan: Planner; revision: string | null; legacy: string | null; duplicate: boolean };
const args = ({ family, actor, channel }: Access) => ({
  p_family: family,
  p_actor: actor,
  p_job: channel?.job,
  p_claim: channel?.claim,
});
const context = (family: string) => "family-week:v1:" + family;
function secret() {
  const key = resolveFamilyMemoryKey();
  if (!key) throw new WeekError("Die Familienwoche ist noch nicht eingerichtet.");
  return { key };
}

export function decode(family: string, row: Row): Snapshot {
  const config = secret();
  if (
    row.conflict ||
    row.revision === undefined ||
    row.sealed === undefined ||
    Boolean(row.sealed) !== Boolean(row.revision)
  )
    throw new Error("Missing week state");
  const plan = row.sealed ? planner.parse(open(config, context(family), row.sealed)) : emptyPlan();
  if (!row.sealed && row.legacy) {
    const items = openFamilyMemory(config.key, family, row.legacy).shopping ?? [];
    plan.manual = items.map((name, i) => {
      let food;
      try {
        food = parseFood(name);
      } catch {
        food = { name, unit: "Stück" as const, amount: 1 };
      }
      return { ...food, id: "legacy-" + i };
    });
  }
  return { plan, revision: row.revision, legacy: row.legacy_revision ?? null, duplicate: !!row.duplicate };
}
export function encode(family: string, plan: Planner) {
  const valid = planner.safeParse(plan);
  if (!valid.success)
    throw new WeekError("Die Eingabe passt nicht in den Plan. Bitte prüfe Mengen und Anzahl.");
  const sealed = seal(secret(), context(family), valid.data);
  if (sealed.length > 2097152) throw new WeekError("Der Speicher für eure Familienwoche ist voll.");
  return sealed;
}
export async function readWeek(db: Db, access: Access, operation?: string) {
  const { data, error } = await db.rpc("family_week", { ...args(access), p_operation: operation });
  if (error) throw new Error("Week read failed");
  if (!data) throw new Denied();
  return decode(access.family, data);
}
export async function saveWeek(db: Db, access: Access, snapshot: Snapshot, operation: string) {
  if (snapshot.duplicate) return snapshot;
  const { data, error } = await db.rpc("family_week", {
    ...args(access),
    p_operation: operation,
    p_expected: snapshot.revision ?? undefined,
    p_legacy: snapshot.legacy ?? undefined,
    p_sealed: encode(access.family, snapshot.plan),
  });
  if (error) throw new Error("Week write failed");
  if (!data) throw new Denied();
  if (data.conflict) throw new Conflict();
  if (data.duplicate) return decode(access.family, data);
  if (!data.revision) throw new Error("Missing revision");
  return { ...snapshot, revision: data.revision, legacy: null };
}
