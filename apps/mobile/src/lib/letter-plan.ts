import type { PlanEntry } from "./plan-entries";
import { getSupabase } from "./supabase";

export interface SavedTarget {
  id: string;
  kind: "event" | "task";
  label: string;
}

// Resolve persisted rows, since confirmation can remove duplicate suggestions.
export async function savedTarget(familyId: string, documentId: string, calendar: boolean, signal: AbortSignal): Promise<SavedTarget | null> {
  const db = getSupabase();
  if (calendar) {
    const { data } = await db.from("calendar_events").select("id, title, starts_on")
      .eq("family_id", familyId).eq("document_id", documentId)
      .order("starts_on").order("id").limit(1).abortSignal(signal).maybeSingle();
    if (!data) return null;
    const day = new Date(`${data.starts_on}T12:00:00`);
    const date = day.toLocaleDateString("de-DE", {
      day: "numeric", month: "long",
      ...(day.getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
    });
    const title = data.title.length <= 16 ? data.title : "Termin";
    return { kind: "event", id: data.id, label: `${title} am ${date} ansehen` };
  }
  const { data } = await db.from("tasks").select("id, title")
    .eq("family_id", familyId).eq("document_id", documentId)
    .eq("confirmed", true).eq("status", "open")
    .order("due_date", { nullsFirst: false }).order("id").limit(1).abortSignal(signal).maybeSingle();
  return data ? { kind: "task", id: data.id, label: data.title.length <= 20 ? `„${data.title}“ ansehen` : "Aufgabe ansehen" } : null;
}

function keywords(title: string) {
  return new Set(title.toLocaleLowerCase("de").split(/[^a-zäöüß]+/)
    .filter((word) => word.length >= 5 && !["termin", "erinnerung", "bitte", "unsere", "schule", "klasse"].includes(word)));
}

export type LetterLink = { documentId: string; title: string };

// The date is already matched in the query. A date alone is too weak to
// suggest a link. Never persist an inferred association.
export function matchLetter(title: string, candidate: string) {
  const terms = keywords(title);
  const shared = [...keywords(candidate)].filter((word) => terms.has(word));
  return shared.length >= 2 || shared.some((word) => word.length >= 9);
}

export async function relatedLetters(familyId: string, entry: PlanEntry, signal: AbortSignal): Promise<LetterLink[]> {
  if (!entry.date) return [];
  const source = entry.kind === "task" ? entry.task : entry.event;
  const { data } = await getSupabase().from("extracted_entities")
    .select("document_id, label, documents!inner(title)")
    .eq("family_id", familyId).eq("confirmed", true)
    .eq("entity_type", "date").eq("normalized_value", entry.date)
    .eq("documents.family_id", familyId).eq("documents.status", "confirmed")
    .limit(40).abortSignal(signal);
  const links = new Map<string, string>();
  for (const row of data ?? []) {
    if (row.document_id === source.document_id) continue;
    const doc = Array.isArray(row.documents) ? row.documents[0] : row.documents;
    if (matchLetter(source.title, [doc?.title, row.label].join(" "))) {
      links.set(row.document_id, doc?.title || row.label || "Brief öffnen");
    }
    if (links.size === 2) break;
  }
  return [...links].map(([documentId, title]) => ({ documentId, title }));
}
