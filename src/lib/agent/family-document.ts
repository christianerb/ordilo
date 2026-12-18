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
