import "server-only";
import { exchange, type Exchange } from "./contracts";
import { redactPII, redactSecretsForStorage } from "@/lib/ai/pii-redact";
import { knownHamburg } from "./school-holidays";
import type { Focus } from "./family-focus";
import type { Memory } from "./memory";

export function publicProfile(memory: Memory) {
  // Keep free-form notes out of prompts. Only locally recognized facts cross the boundary.
  return { ...(memory.tone?{tone:memory.tone}:{}), short: memory.short, emojis: memory.emojis,
    home: knownHamburg(memory.notes) ? "Hamburg" : undefined };
}

export function masked(text: string) {
  return redactPII(redactSecretsForStorage(text))
    .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]+\b/gi, "[E-Mail]")
    .replace(/(?:\+?\d[ ()-]?){9,}/g, "[Nummer]");
}

// Redaction can expand an input. Preserve the final correction as well as
// the opening, always cutting between graphemes, even in mixed scripts.
function excerpt(text: string, limit: number) {
  const clean = masked(text).replace(/[^\P{Cc}\r\n\t]|\p{Cs}/gu," ");
  if (clean.length <= limit) return clean;
  const half = Math.floor((limit - 1) / 2);
  const segments = new Intl.Segmenter(undefined, { granularity:"grapheme" }).segment(clean);
  const first = segments.containing(half)?.index ?? 0;
  const tail = segments.containing(clean.length - half - 1);
  const last = tail ? tail.index + tail.segment.length : clean.length;
  return clean.slice(0, first) + "…" + clean.slice(last);
}

// Store one answer and a bounded window of masked user messages.
export function remember(question: string, answer: string, revision: string | null) {
  return { visible: [], more: false, filter: { match: null, from: null, through: null },
    exchange: exchange.parse({ question: excerpt(question, 1500), answer: excerpt(answer, 3000), revision }) };
}

export function previousExchange(previous: Exchange | undefined, revision: string | null) {
  if (!previous || previous.earlierOnly || previous.revision !== revision) return;
  return { question: previous.question, answer: previous.replyToEarlier === undefined ? previous.answer : "" };
}

// Keep earlier user turns only. Never promote old assistant answers into evidence.
export function recentTurns(previous: Exchange | undefined, revision: string | null, received: string) {
  if (!previous?.received || previous.revision !== revision) return [];
  const now = Date.parse(received);
  const fresh = [...(previous.earlier ?? []), { text: previous.question, at: previous.received }]
    .filter(turn => {
      const age = now - Date.parse(turn.at);
      return age >= 0 && age < 30 * 60_000;
    }).slice(-6);
  // Keep the existing total budget for earlier turns. Drop whole old turns
  // before ever splitting a more recent question or its qualification.
  let remaining = 3600;
  let start = fresh.length;
  while (start && fresh[start - 1].text.length <= remaining) {
    remaining -= fresh[--start].text.length;
  }
  return fresh.slice(start);
}

export function conversationWindow(history: Exchange | undefined, revision: string | null, received: string) {
  const recent = recentTurns(history, revision, received);
  const latest = !history?.received || recent.at(-1)?.at === history.received;
  const previous = latest ? previousExchange(history, revision) : undefined;
  const earlier = previous ? recent.slice(0, -1) : recent;
  const language = latest && (previous || recent.length) ? history?.language : undefined;
  // Match by identity within this window. Two messages can have the same timestamp
  // and trimming may have changed the index or removed the source entirely.
  const source = history?.replyToEarlier === undefined ? undefined : history.earlier?.[history.replyToEarlier];
  const index = history?.replyToEarlier === undefined ? recent.length - 1 : earlier.findIndex(t => t === source);
  const reply = previous && history?.received && history.answer && !history.holiday && !history.calendarDay && index >= 0
    ? { index, answer: history.answer }
    : undefined;
  return { recent, previous, earlier: earlier.length ? earlier : undefined, ...(language && { language }), ...(reply && { reply }) };
}

// Keep only previously masked user text across an intervening local profile read.
// Do not propagate a profile answer, a holiday offer or a new retention timestamp.
export function interruptedExchange(history: Exchange | undefined, focus: Pick<Focus,"memory"|"field"|"evidence"|"gap">, received: string): Exchange | undefined {
  if (focus.evidence || focus.gap || focus.field !== "birthday") return;
  return earlierUserTurns(history, focus.memory, received);
}

// Carry only masked user turns through a read-only interruption. The model
// boundary rechecks every timestamp and the current memory revision.
export function earlierUserTurns(history: Exchange | undefined, revision: string | null, received: string) {
  if (history?.holiday || history?.calendarDay) return;
  const recent = recentTurns(history, revision, received);
  const last = recent.pop();
  if (!last) return;
  // A language hint belongs to the most recent eligible turn. Never borrow
  // the language of a discarded turn or return the local lookup's answer.
  const language = history?.received === last.at ? history.language : undefined;
  return { question: last.text, answer: "" as const, received: last.at, revision,
    earlierOnly: true as const, earlier: recent, ...(language && {language}) };
}
