import "server-only";
import { createHash } from "node:crypto";
import type { FamilyGraph } from "@/lib/agent/family-graph";
import type { SharedFamilyMemory } from "@/lib/agent/memory";

const key = (note: string) => createHash("sha256").update(note).digest("hex");

// Keep provenance inside the encrypted shared record. Unchanged legacy
// entries stay unattributed, even on the first write by a new participant.
export function attributeNotes<T extends SharedFamilyMemory>(before: SharedFamilyMemory, next: T,
  actor: string, now: Date, learned = false): T {
  if (before.notes === next.notes) return next;
  const previous = new Map(before.noteSources?.map(entry => [entry.key, entry]));
  const existing = new Set(before.notes);
  const noteSources = next.notes.flatMap(note => {
    const id = key(note);
    if (!existing.has(note))
      return [{ key: id, actor, at: now.toISOString(), ...(learned && { learned: true as const }) }];
    const prior = previous.get(id);
    return prior ? [prior] : [];
  });
  const result = { ...next };
  if (noteSources.length) result.noteSources = noteSources;
  else delete result.noteSources;
  return result;
}

export function noteSource(memory: SharedFamilyMemory) {
  const sources = new Map(memory.noteSources?.map(entry => [entry.key, entry]));
  return (note: string) => sources.get(key(note));
}

// Render only a unique, currently authorized display name. No account IDs
// or provenance are added to prompts, exports or private notes.
export function noteDisplay(memory: SharedFamilyMemory, graph?: FamilyGraph) {
  const sourceFor = noteSource(memory);
  return (note: string) => {
    const source = sourceFor(note);
    if (!graph || !source) return note;
    const matches = graph.members.filter(person => person.linked_user_id === source.actor);
    if (matches.length !== 1) return note;
    const date = new Intl.DateTimeFormat("de-DE", { dateStyle: "short", timeZone: "Europe/Berlin" })
      .format(new Date(source.at));
    return note + " · " + (source.learned ? "automatisch aus dem Chat von " : "") +
      matches[0].name.slice(0, 70) + " · " + date;
  };
}
