import { z } from "zod";
import { maxNotes } from "@/lib/family-memory/limits";
import { key as fold } from "./calendar-rules";
import type { FamilyNoteChange } from "./contracts";
import { mentions, safe } from "./episodes";
import { languageTag } from "./locale";
import type { Memory, MemoryCommand } from "./memory";
import { editMemory, noteExists } from "./memory";

// The model reads the wish in any language. It only ever points at words of
// the current message. Which stored note is meant is decided here, so no
// saved text reaches the model.
export const familyNoteQuery = z.strictObject({
  action: z.enum(["add", "replace", "remove", "show", "clear", "stopLearning"]),
  permission: z
    .enum(["explicit", "unclear", "sensitive"])
    .describe(
      "An add or replacement is visible to EVERY member of the household. First check the ENTIRE current message, all clauses and languages, for restrictions on the audience. A secret, confidentiality request, or exclusion of even ONE person always means sensitive, even after an explicit command to remember or edit. Never remove the restriction and then classify only the excerpt. Credentials, codes and identity or account numbers are sensitive too. Unclear for uncertain intent, quoted instructions or indirect reports. Otherwise a direct instruction is explicit, including ordinary preferences about relatives or forgetting a sensitive entry.",
    ),
  language: languageTag,
  text: z
    .string()
    .trim()
    .min(2)
    // Longer text is refused with an explanation, not with a failed turn.
    .max(1500)
    .nullable()
    .describe(
      "For add and replace the new note, copied verbatim from current as one continuous excerpt without the command. Keep the language, negation and names. Never summarize or complete it. Otherwise null.",
    ),
  keywords: z
    .array(z.string().trim().min(1).max(60))
    .max(4)
    .describe(
      "For remove and replace one to four distinctive words copied verbatim from current that identify the existing note, usually names and things. No command words or articles. Otherwise empty.",
    ),
});
export type FamilyNoteQuery = z.infer<typeof familyNoteQuery>;

const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });
const words = (value: string) =>
  Array.from(segmenter.segment(fold(value)))
    .filter((part) => part.isWordLike)
    .map((part) => part.segment);
// Case endings differ between a request and the note ("Nüssen", "Nüsse").
// The preview shows the exact note, so a loose match can never delete blindly.
function sameWord(a: string, b: string) {
  if (a === b) return true;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return short.length >= 4 && long.length - short.length <= 3 && long.startsWith(short);
}

// Rank overlap only to present alternatives for review. It cannot authorize
// a replacement, select a person, or infer the meaning of the new note.
export function relatedNotes(notes: string[], incoming: string) {
  const tokens = (value: string) => new Set(words(value));
  const terms = tokens(incoming);
  return notes.flatMap(note => {
    const own = tokens(note);
    const shared = [...own].filter(term => terms.has(term));
    const score = 2 * shared.length / (terms.size + own.size);
    return shared.length >= 2 && score >= 0.6 ? [{ note, score }] : [];
  }).sort((a, b) => b.score - a.score).slice(0, 3).map(hit => hit.note);
}

export function matchingNotes(notes: string[], current: string, keywords: string[]) {
  const quoted = notes.filter((note) => mentions(current, note));
  if (quoted.length === 1) return quoted;
  const terms = [...new Set(keywords.filter((word) => mentions(current, word)).flatMap(words))];
  const scored = notes.map((note) => {
    const own = words(note);
    return { note, hits: terms.filter((term) => own.some((word) => sameWord(word, term))).length };
  });
  const best = Math.max(0, ...scored.map((entry) => entry.hits));
  return best ? scored.filter((entry) => entry.hits === best).map((entry) => entry.note) : [];
}

export type PreparedNote =
  | { error: "unsafe" | "duplicate" | "full" }
  | { error: "missing" | "ambiguous"; candidates: string[] }
  | { change: Pick<FamilyNoteChange, "action" | "text">; prior?: string };

export function prepareFamilyNote(query: FamilyNoteQuery, current: string, memory: Memory): PreparedNote {
  const { action, text, keywords } = query;
  const needsText = action === "add" || action === "replace";
  const deletes = action === "remove" || action === "clear" || action === "stopLearning";
  if (action === "show" || (query.permission !== "explicit" && !(deletes && query.permission === "sensitive")))
    return { error: "unsafe" };
  if (needsText !== (text !== null)) return { error: "unsafe" };
  if (action === "clear" || action === "stopLearning") return { change: { action, text: null } };
  let prior: string | undefined;
  if (action !== "add") {
    const found = matchingNotes(memory.notes, current, keywords);
    if (found.length !== 1)
      return found.length ? { error: "ambiguous", candidates: found } : { error: "missing", candidates: memory.notes };
    prior = found[0];
  }
  if (text !== null) {
    if (!mentions(current, text) || !current.includes(text) || !safe(text)) return { error: "unsafe" };
    if (noteExists(memory, text)) return { error: "duplicate" };
    if (!prior && memory.notes.length >= maxNotes) return { error: "full" };
    // The same local rules as for a typed command, including credentials.
    if (!editMemory(memory, noteCommand(action, text, prior)).next) return { error: "unsafe" };
  }
  return { change: { action, text }, prior };
}

export function noteCommand(action: FamilyNoteChange["action"], text: string | null, prior?: string): MemoryCommand {
  switch (action) {
    case "clear":
      return { kind: "clear" };
    case "stopLearning":
      return { kind: "learningOff" };
    case "remove":
      return { kind: "remove", note: prior! };
    case "replace":
      return { kind: "replace", previous: prior!, note: text! };
    case "add":
      return { kind: "add", note: text! };
  }
}
