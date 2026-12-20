import "server-only";
import { exchange, type Exchange } from "./contracts";
import { redactPII, redactSecretsForStorage } from "@/lib/ai/pii-redact";
import { knownHamburg } from "./school-holidays";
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

// Store one answer and a bounded window of masked user messages.
export function remember(question: string, answer: string, revision: string | null) {
  return { visible: [], more: false, filter: { match: null, from: null, through: null },
    exchange: exchange.parse({ question: masked(question).slice(0, 600), answer: masked(answer).slice(0, 900), revision }) };
}

export function previousExchange(previous: Exchange | undefined, revision: string | null) {
  if (!previous || previous.revision !== revision) return;
  return { question: previous.question, answer: previous.answer };
}

// Keep earlier user turns only. Never promote old assistant answers into evidence.
export function recentTurns(previous: Exchange | undefined, revision: string | null, received: string) {
  if (!previous?.received || previous.revision !== revision) return [];
  const now = Date.parse(received);
  return [...(previous.earlier ?? []), { text: previous.question, at: previous.received }]
    .filter(turn => {
      const age = now - Date.parse(turn.at);
      return age >= 0 && age < 30 * 60_000;
    }).slice(-6);
}

export function conversationWindow(history: Exchange | undefined, revision: string | null, received: string) {
  const recent = recentTurns(history, revision, received);
  const latest = !history?.received || recent.at(-1)?.at === history.received;
  const previous = latest ? previousExchange(history, revision) : undefined;
  const earlier = previous ? recent.slice(0, -1) : recent;
  return { recent, previous, earlier: earlier.length ? earlier : undefined };
}
