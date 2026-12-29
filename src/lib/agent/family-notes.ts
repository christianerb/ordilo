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
  action: z.enum(["add", "replace", "remove", "show", "style", "clear", "stopLearning"]),
  permission: z
    .enum(["explicit", "unclear", "sensitive"])
    .describe(
      "explicit only for the speaker's own direct request. sensitive only for adding or changing a note with passwords, codes, account or identity numbers or anything the speaker wants to keep from the family. Forgetting such a note is explicit. Otherwise unclear.",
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
  style: z
    .strictObject({
      length: z.enum(["short", "normal"]).nullable(),
      emojis: z.enum(["with", "without"]).nullable(),
      tone: z.enum(["direct", "warm", "standard"]).nullable(),
    })
    .nullable()
    .describe("For style only. Set just what the speaker asked to change for all future replies. Otherwise null."),
});
export type FamilyNoteQuery = z.infer<typeof familyNoteQuery>;

const segmenter = new Intl.Segmenter("de", { granularity: "word" });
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

export type NoteStyle = Extract<MemoryCommand, { kind: "answerStyle" }>;
export type PreparedNote =
  | { error: "unsafe" | "duplicate" | "full" }
  | { error: "missing" | "ambiguous"; candidates: string[] }
  | { style: NoteStyle }
  | { change: Pick<FamilyNoteChange, "action" | "text">; prior?: string };

export function prepareFamilyNote(query: FamilyNoteQuery, current: string, memory: Memory): PreparedNote {
  const { action, text, keywords, style } = query;
  const needsText = action === "add" || action === "replace";
  const deletes = action === "remove" || action === "clear" || action === "stopLearning";
  if (action === "show" || (query.permission !== "explicit" && !(deletes && query.permission === "sensitive")))
    return { error: "unsafe" };
  if (needsText !== (text !== null) || (action === "style") !== (style !== null)) return { error: "unsafe" };
  if (action === "style") {
    const command: NoteStyle = {
      kind: "answerStyle",
      ...(style!.length && { short: style!.length === "short" }),
      ...(style!.emojis && { emojis: style!.emojis === "with" }),
      ...(style!.tone && { tone: style!.tone }),
    };
    return Object.keys(command).length > 1 ? { style: command } : { error: "unsafe" };
  }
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
