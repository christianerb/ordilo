import { rankMemory, planningPriority, localAlternatives } from "./relevance";
import { lifetimes } from "@/lib/agent/personal-details";
import { maxFamilyCipher } from "@/lib/family-memory/limits";
import "server-only";
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { maxNotes, sharedFamilyMemorySchema, type SharedFamilyMemory } from "@/lib/agent/memory";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

type DbClient = SupabaseClient<Database>;

const KEY_RE = /^[a-f0-9]{64}$/i;
const DETAIL_LABELS: Record<string, string> = {
  role: "Rolle",
  routine: "Routine",
  preference: "Vorliebe",
  event: "Ereignis",
  friend: "Freundschaft",
  hobby: "Hobby",
};

export function resolveFamilyMemoryKey(fallback?: string): string | null {
  const candidate =
    process.env.FAMILY_MEMORY_KEY?.trim() ||
    process.env.WHATSAPP_DATA_KEY?.trim() ||
    fallback?.trim() ||
    "";
  return KEY_RE.test(candidate) ? candidate : null;
}

export function familyMemoryAad(familyId: string): string {
  return "family_memory:" + familyId;
}

export function sealFamilyMemory(key: string, familyId: string, memory: SharedFamilyMemory): string {
  const validated = sharedFamilyMemorySchema.parse(memory);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(key, "hex"), iv);
  cipher.setAAD(Buffer.from(familyMemoryAad(familyId)));
  const body = Buffer.concat([cipher.update(JSON.stringify(validated)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

export function openFamilyMemory(key: string, familyId: string, sealed: string): SharedFamilyMemory {
  const raw = Buffer.from(sealed, "base64");
  const cipher = createDecipheriv("aes-256-gcm", Buffer.from(key, "hex"), raw.subarray(0, 12));
  cipher.setAAD(Buffer.from(familyMemoryAad(familyId)));
  cipher.setAuthTag(raw.subarray(12, 28));
  const decoded: unknown = JSON.parse(Buffer.concat([cipher.update(raw.subarray(28)), cipher.final()]).toString());
  return sharedFamilyMemorySchema.parse(decoded);
}

export function emptySharedFamilyMemory(): SharedFamilyMemory {
  return { version: 1, notes: [] };
}

export async function loadFamilyMemory(
  client: DbClient,
  familyId: string,
  explicitKey?: string | null,
): Promise<{
  configured: boolean;
  revision: string | null;
  memory: SharedFamilyMemory;
}> {
  const key = explicitKey !== undefined ? explicitKey : resolveFamilyMemoryKey();
  if (!key) {
    return { configured: false, revision: null, memory: emptySharedFamilyMemory() };
  }
  const { data, error } = await client
    .from("family_memory")
    .select("revision, sealed")
    .eq("family_id", familyId)
    .maybeSingle();
  if (error) return { configured: false, revision: null, memory: emptySharedFamilyMemory() };
  if (!data) {
    return { configured: true, revision: null, memory: emptySharedFamilyMemory() };
  }
  if (!data.sealed) {
    return { configured: true, revision: data.revision, memory: emptySharedFamilyMemory() };
  }
  try {
    return {
      configured: true,
      revision: data.revision,
      memory: openFamilyMemory(key, familyId, data.sealed),
    };
  } catch {
    // An unreadable or newer schema must never become a writable empty one.
    return { configured: false, revision: null, memory: emptySharedFamilyMemory() };
  }
}

export async function saveFamilyMemory(
  client: DbClient,
  familyId: string,
  memory: SharedFamilyMemory,
  expectedRevision: string | null,
  explicitKey?: string | null,
): Promise<
  | { ok: true; revision: string; memory: SharedFamilyMemory }
  | { ok: false; reason: "unconfigured" | "conflict" | "too_large" | "error" }
> {
  const key = explicitKey !== undefined ? explicitKey : resolveFamilyMemoryKey();
  if (!key) return { ok: false, reason: "unconfigured" };

  const validated = sharedFamilyMemorySchema.parse(memory);
  const sealed = sealFamilyMemory(key, familyId, validated);
  if (sealed.length > maxFamilyCipher) return { ok: false, reason: "too_large" };

  const nextRevision = randomUUID();
  const nowIso = new Date().toISOString();

  if (expectedRevision === null) {
    const { error } = await client.from("family_memory").insert({
      family_id: familyId,
      revision: nextRevision,
      context_revision: nextRevision,
      sealed,
      updated_at: nowIso,
    });
    if (error) {
      return { ok: false, reason: error.code === "23505" ? "conflict" : "error" };
    }
    return { ok: true, revision: nextRevision, memory: validated };
  }

  const { data, error } = await client
    .from("family_memory")
    .update({
      revision: nextRevision,
      context_revision: nextRevision,
      sealed,
      updated_at: nowIso,
    })
    .eq("family_id", familyId)
    .eq("revision", expectedRevision)
    .select("revision");
  if (error) return { ok: false, reason: "error" };
  if (!data?.length) return { ok: false, reason: "conflict" };
  return { ok: true, revision: nextRevision, memory: validated };
}

export type FamilyMemberRef = { id?: string; name: string; role?: string | null };

export type ClientFamilyMemory = {
  notes: string[];
  details: Array<{
    memberId: string;
    memberName: string;
    kind: string;
    kindLabel: string;
    category?: string;
    value: string;
    sharedBy?: string;
  }>;
  schools: Array<{
    memberId: string;
    memberName: string;
    value: string;
    sharedBy?: string;
  }>;
  plans: Array<{
    memberId: string;
    memberName: string;
    event: string;
    statement: string;
    cancelled?: boolean;
    sharedBy?: string;
  }>;
};

function isDetailActive(observed: string, kind: keyof typeof lifetimes, nowMs: number): boolean {
  const days = lifetimes[kind];
  const ts = Date.parse(observed);
  return Number.isFinite(ts) && ts <= nowMs && ts + days * 86_400_000 > nowMs;
}

export function serializeFamilyMemoryForClient(
  memory: SharedFamilyMemory,
  members: readonly FamilyMemberRef[],
  now = new Date(),
): ClientFamilyMemory {
  const nowMs = now.getTime();
  const byId = new Map(members.filter(m => m.id).map(m => [m.id!, m.name]));

  const details = (memory.details ?? [])
    .filter(d => isDetailActive(d.observed, d.kind, nowMs))
    .map(d => ({
      memberId: d.member,
      memberName: byId.get(d.member) ?? "Familienmitglied",
      kind: d.kind,
      ...(d.category ? {category:d.category} : {}),
      kindLabel: d.category ?? DETAIL_LABELS[d.kind] ?? d.kind,
      value: d.value,
      ...(d.sharedBy ? { sharedBy: d.sharedBy } : {}),
    }));

  const schools = (memory.learning ?? [])
    .filter(g => g.fact && Date.parse(g.fact.validUntil) > nowMs)
    .map(g => ({
      memberId: g.memberId,
      memberName: byId.get(g.memberId) ?? "Familienmitglied",
      value: g.fact!.value,
      ...(g.fact!.sharedBy ? { sharedBy: g.fact!.sharedBy } : {}),
    }));

  const plans = (memory.plans ?? []).flatMap(g =>
    g.versions
      .filter(v => !v.ended && Date.parse(v.expires) > nowMs)
      .map(v => ({
        memberId: g.memberId,
        memberName: byId.get(g.memberId) ?? "Familienmitglied",
        event: v.event,
        statement: v.statement,
        ...(v.cancelled ? { cancelled: true } : {}),
        ...(v.sharedBy ? { sharedBy: v.sharedBy } : {}),
      })),
  );

  return {
    notes: [...memory.notes],
    details,
    schools,
    plans,
  };
}

export function formatFamilyMemoryForPrompt(
  memory: SharedFamilyMemory,
  members: readonly FamilyMemberRef[],
  now = new Date(),
  query = "",
  alternatives: readonly string[] = [],
): string {
  const view = serializeFamilyMemoryForClient(memory, members, now);
  const lines: string[] = [];

  for (const note of view.notes) {
    lines.push(`- ${note}`);
  }
  for (const school of view.schools) {
    const by = school.sharedBy ? ` (geteilt von ${school.sharedBy})` : "";
    lines.push(`- ${school.memberName}: Schule ${school.value}${by}`);
  }
  for (const detail of view.details) {
    const by = detail.sharedBy ? ` (geteilt von ${detail.sharedBy})` : "";
    lines.push(`- ${detail.memberName} (${detail.kindLabel}): ${detail.value}${by}`);
  }
  for (const plan of view.plans) {
    const by = plan.sharedBy ? ` (geteilt von ${plan.sharedBy})` : "";
    lines.push(`- ${plan.cancelled ? "Absage" : "Plan"} ${plan.memberName}: ${plan.statement}${by}`);
  }

  if (!lines.length) return "";
  const selected: string[] = [];
  let length = 0;
  const priorities = [
    ...view.notes.map(note=>planningPriority(query,note)),
    ...view.schools.map(()=>0),
    ...view.details.map(d=>planningPriority(query,d.value,d.kind)),
    ...view.plans.map(()=>0),
  ];
  const related=[...localAlternatives(query),...alternatives];
  if (related.length) {
    for (const match of rankMemory(lines,related.join(" "))) {
      priorities[match.index]+=Math.min(14,match.score*0.75);
    }
  }
  const ranked = rankMemory(lines,query).map(row=>({...row,score:row.score+priorities[row.index]}))
    .sort((a,b)=>b.score-a.score || a.index-b.index);
  for (const {value} of ranked) {
    if (length + value.length > 1500) continue;
    selected.push(value);
    length += value.length + 1;
    if (selected.length >= 20) break;
  }
  return selected.join("\n");
}

export type FamilyMemoryPatchAction =
  | { kind: "add_note"; note: string }
  | { kind: "remove_note"; index: number }
  | { kind: "remove_detail"; memberId: string; detailKind: string; value: string; category?: string | null }
  | { kind: "remove_school"; memberId: string }
  | { kind: "remove_plan"; memberId: string; event: string }
  | { kind: "clear_all" };

export function applyFamilyMemoryPatch(
  current: SharedFamilyMemory,
  action: FamilyMemoryPatchAction,
): { ok: true; next: SharedFamilyMemory } | { ok: false; error: string } {
  if (action.kind === "clear_all") {
    // This screen manages knowledge, never bilateral requests or shopping.
    return { ok: true, next: { ...emptySharedFamilyMemory(),
      ...(current.requests?.length && { requests: current.requests }),
      ...(current.shopping?.length && { shopping: current.shopping }),
    } };
  }
  if (action.kind === "add_note") {
    const note = action.note.replace(/\s+/gu, " ").trim();
    if (!note || note.length > 160) return { ok: false, error: "Die Notiz darf höchstens 160 Zeichen lang sein." };
    if (current.notes.some(n => n.toLocaleLowerCase("de") === note.toLocaleLowerCase("de"))) {
      return { ok: true, next: current };
    }
    if (current.notes.length >= maxNotes) {
      return { ok: false, error: `Es sind schon ${maxNotes} Notizen gespeichert. Lösche zuerst eine alte Notiz.` };
    }
    return { ok: true, next: { ...current, notes: [...current.notes, note] } };
  }
  if (action.kind === "remove_note") {
    if (action.index < 0 || action.index >= current.notes.length) {
      return { ok: true, next: current };
    }
    return {
      ok: true,
      next: { ...current, notes: current.notes.filter((_, i) => i !== action.index) },
    };
  }
  if (action.kind === "remove_detail") {
    const matches=(current.details??[]).filter(d=>d.member===action.memberId && d.kind===action.detailKind &&
      d.value===action.value && (action.category===undefined || (d.category??null)===action.category));
    if(matches.length>1) return {ok:false,error:"Mehrere Angaben passen. Bitte aktualisiere die App und wähle die Angabe erneut."};
    const nextDetails=(current.details??[]).filter(d=>d!==matches[0]);
    const next: SharedFamilyMemory = { ...current };
    if (nextDetails.length) next.details = nextDetails;
    else delete next.details;
    return { ok: true, next };
  }
  if (action.kind === "remove_school") {
    const nextLearning = (current.learning ?? [])
      .map(g => (g.memberId === action.memberId ? { ...g, fact: undefined } : g))
      .map(g => {
        if (g.fact === undefined) {
          const rest = { ...g };
          delete rest.fact;
          return rest;
        }
        return g;
      });
    const next: SharedFamilyMemory = { ...current };
    if (nextLearning.length) next.learning = nextLearning;
    else delete next.learning;
    return { ok: true, next };
  }
  if (action.kind === "remove_plan") {
    const nextPlans = (current.plans ?? [])
      .map(g =>
        g.memberId === action.memberId
          ? { ...g, versions: g.versions.filter(v => v.event !== action.event) }
          : g,
      )
      .filter(g => g.versions.length > 0);
    const next: SharedFamilyMemory = { ...current };
    if (nextPlans.length) next.plans = nextPlans;
    else delete next.plans;
    return { ok: true, next };
  }
  return { ok: false, error: "Unbekannte Aktion." };
}
