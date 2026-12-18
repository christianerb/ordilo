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

// Keep just one exchange. A follow-up cannot carry the whole transcript forward.
export function remember(question: string, answer: string, revision: string | null) {
  return { visible: [], more: false, filter: { match: null, from: null, through: null },
    exchange: exchange.parse({ question: masked(question).slice(0, 600), answer: masked(answer).slice(0, 900), revision }) };
}

export function previousExchange(previous: Exchange | undefined, revision: string | null) {
  if (!previous || previous.revision !== revision) return;
  return { question: previous.question, answer: previous.answer };
}
