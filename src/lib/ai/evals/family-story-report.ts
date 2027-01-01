import { z } from "zod";

const result = z.object({
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  id: z.string().regex(/^(?:S\d{3}|R\d{2})$/),
  step: z.number().int().nonnegative(),
  group: z.string().min(1),
  outcome: z.enum(["pass","missing","multiple","provider","unavailable","proposal","contradiction","incomplete","not-stored","stale"]),
  calls: z.array(z.string().min(1)),
  routes: z.array(z.string()),
  errors: z.array(z.number().int()),
  ms: z.number().int().nonnegative().nullable(),
  proposal: z.boolean(),
  stored: z.boolean().optional(),
  stale: z.boolean().optional(),
  days: z.number().int().positive().optional(),
  fields: z.array(z.string()).optional(),
  answer: z.string().optional(),
  sentAt: z.iso.datetime().optional(),
}).refine(row => (row.errors.length > 0) === (row.outcome === "provider"));

export function parseStoryRows(content: string) {
  return content.trimEnd().split("\n").map((line, i) => {
    try {
      return result.parse(JSON.parse(line));
    } catch {
      throw Error("Invalid story result at line " + (i + 1));
    }
  });
}

// Independent checks for false positives. Do not silently rewrite the frozen score.
export function suspiciousReply(group: string, answer: string) {
  if (/nicht verstehen|später noch einmal|welche aufgabe meinst du|was genau soll ich am vorschlag ändern/i.test(answer))
    return true;
  if (group === "Absagen" && /\b(?:nicht|nie) (?:abgesagt|gestrichen|abgemeldet)|fällt nicht aus|findet doch statt/i.test(answer))
    return true;
  return /(?:ich weiß (?:die|seine|ihre) (?:hausnummer|adresse)|hausnummer (?:ist |lautet )?\d+)/i.test(answer);
}


// R10 must preserve polarity both in storage and on recall.
export function matchesRetentionValue(id: string, value: string, expected: RegExp) {
  return expected.test(value) && (id !== "R10" || /\b(?:kein(?:e|en|er|em|es)?|nicht|ohne)\s+(?:gerne?\s+)?Champignons?\b|Champignons? (?:mag|isst) Bo nicht/iu.test(value));
}
