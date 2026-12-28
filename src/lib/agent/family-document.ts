import { z } from "zod";
import { subject } from "./family-path";
import { key } from "./family-graph";

export const familyDocument = subject.extend({
  terms: z.array(z.string().trim().min(2).max(64).regex(/^[\p{L}\p{M}\p{N}]+$/u)).min(1).max(6),
});
export type FamilyDocument = z.infer<typeof familyDocument>;

export function containsTerms(text: string, terms: string[]) {
  const words = new Set(key(text).match(/[\p{L}\p{M}\p{N}]+/gu));
  return terms.length > 0 && terms.every(term => words.has(key(term)));
}

// A ranked preview can hide a second hit. Check the original sentences before
// allowing the existing redaction and quotation pipeline to choose one.
export function uniqueDocumentLine(docs: { id: string; ocr_text: string | null }[], terms: string[]) {
  let hit: { id: string; text: string } | undefined;
  for (const doc of docs) {
    if (!doc.ocr_text || doc.ocr_text.length > 100_000) return;
    for (const line of doc.ocr_text.split(/\n+|(?<=[.!?])\s+/u)) {
      if (!containsTerms(line,terms)) continue;
      if (hit) return;
      hit = { id:doc.id, text:line.trim() };
    }
  }
  return hit;
}
