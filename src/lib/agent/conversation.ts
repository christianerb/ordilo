import "server-only";
import { exchange, replyLimit, type Exchange } from "./contracts";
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

// Mask each side before it can enter the encrypted conversation window.
export function remember(question: string, answer: string, revision: string | null) {
  return { visible: [], more: false, filter: { match: null, from: null, through: null },
    exchange: exchange.parse({ question: excerpt(question, 1500), answer: excerpt(answer, replyLimit), revision }) };
}

export function previousExchange(previous: Exchange | undefined, revision: string | null) {
  if (!previous || previous.earlierOnly || previous.revision !== revision) return;
  return { question: previous.question, answer: previous.replyToEarlier === undefined ? previous.answer : "" };
}

// A reply from private data is stored blank and without any earlier answers.
// A blank after a reaction still carries the answer it refers to.
export function withheldAnswer(history: Exchange) {
  return !history.answer && history.replyToEarlier === undefined && !history.earlier?.some(turn => turn.answer);
}

type Dialogue = NonNullable<Exchange["earlier"]>;

function eligibleTurns(previous: Exchange | undefined, revision: string | null, received: string): Dialogue {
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

// Local lookups and tool planning never inherit older assistant messages.
function userTurns(turns: Dialogue) {
  return turns.map(({ text, at }) => ({ text, at }));
}

export function recentTurns(previous: Exchange | undefined, revision: string | null, received: string) {
  return userTurns(eligibleTurns(previous, revision, received));
}

// Only retain an exact calendar filter while its source is still among
// the masked user turns. A follow-up cannot extend that original lifetime.
function hasTerm(turns: Dialogue, term: string) {
  const normalize = (value: string) => value.normalize("NFC").toLocaleLowerCase("de");
  return turns.some(turn => normalize(turn.text).includes(normalize(term)));
}

export function lookupTrace() {
  let last: Exchange["lookup"];
  let calendarTerm: string | undefined;
  let calendarRead = false;
  let documentRead = false;
  return {
    calendar(term?: string) {
      last = "calendar";
      calendarRead = true;
      if (term) calendarTerm = term;
    },
    // A contextual read must not displace a specific document or calendar.
    familyNotes() { last ??= "familyContext"; },
    document(source: "latestDocument" | "searchDocuments") {
      last = source;
      documentRead = true;
    },
    get calendarRead() { return calendarRead; },
    get documentRead() { return documentRead; },
    attach(exchange: Exchange) {
      if (last) exchange.lookup = last;
      if (calendarTerm && exchange.received && hasTerm(
        [...exchange.earlier ?? [], { text: exchange.question, at: exchange.received }], calendarTerm,
      )) exchange.calendarTerm = calendarTerm;
    },
  };
}

export function conversationWindow(history: Exchange | undefined, revision: string | null, received: string) {
  const turns = eligibleTurns(history, revision, received);
  const recent = userTurns(turns);
  const latest = !history?.received || recent.at(-1)?.at === history.received;
  const previous = latest ? previousExchange(history, revision) : undefined;
  const earlier = previous ? recent.slice(0, -1) : recent;
  const language = latest && (previous || recent.length) ? history?.language : undefined;
  const previousLookup = previous && history?.received ? history.lookup : undefined;
  const previousTerm = previousLookup && history?.calendarTerm && hasTerm(recent, history.calendarTerm)
    ? history.calendarTerm : undefined;
  const window = { recent, previous, previousLookup, previousTerm, earlier: earlier.length ? earlier : undefined, ...(language && { language }) };
  if (!previous || !history?.received || history.holiday || history.calendarDay || history.webLookup) return { ...window, dialogue: undefined };

  // Match a legacy answer by identity before projecting the turns. Timestamps
  // can coincide and trimming may have removed the original question.
  const source = history.replyToEarlier === undefined ? turns.at(-1) : history.earlier?.[history.replyToEarlier];
  const dialogue = turns.map(turn => ({
    ...turn,
    ...(turn === source && history.answer && { answer: history.answer }),
    ...(turn === turns.at(-1) && history.state && { state: history.state }),
  }));
  // Reserve one of the six dialogue slots for the latest correction or
  // withdrawal across asides. Keep its original clock and only the speaker's
  // masked text. The tool planner and private lookups keep the recent suffix.
  const oldest = history.earlier?.[0];
  if (oldest && history.earlier?.length === 6 && turns.length === 6 && oldest !== turns[0] &&
      (oldest.state === "withdrawal" || oldest.state === "correction") &&
      !dialogue.some(t => t.state === "correction" || t.state === "withdrawal") &&
      Date.parse(received) - Date.parse(oldest.at) < 30 * 60_000 &&
      Date.parse(oldest.at) <= Date.parse(turns[0].at) &&
      oldest.text.length + turns.slice(1).reduce((size, t) => size + t.text.length, 0) <= 3600) {
    dialogue[0] = { text: oldest.text, at: oldest.at, state: oldest.state };
  }
  return { ...window, dialogue };
}

// Keep whole replies, newest first within a separate character budget.
// Each expires with its original user turn, even after multiple clarifications.
export function retainReplies(turns: Dialogue) {
  let remaining = replyLimit;
  let start = turns.length;
  while (start && (remaining -= turns[start - 1].answer?.length ?? 0) >= 0) start--;
  return turns.map((turn, i) => i < start ? { text: turn.text, at: turn.at, state: turn.state } : turn);
}

// Keep only previously masked user text across an intervening local profile read.
// Do not propagate a profile answer, a holiday offer or a new retention timestamp.
export function interruptedExchange(history: Exchange | undefined, focus: Pick<Focus,"memory"|"field"|"evidence"|"gap">, received: string): Exchange | undefined {
  if (focus.evidence || focus.gap || !focus.field ||
      !["birthday", "age", "relationship"].includes(focus.field)) return;
  return earlierUserTurns(history, focus.memory, received);
}

// A suggestion is not evidence that something was done. Keep only the
// speaker's masked words in the same private conversation window.
export function previewHistory(history: Exchange | undefined, revision: string | null, received: string, text: string) {
  const { exchange } = remember(text, "", revision);
  exchange.received = new Date(received).toISOString();
  exchange.earlier = recentTurns(history, revision, received);
  return earlierUserTurns(exchange, revision, received);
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
