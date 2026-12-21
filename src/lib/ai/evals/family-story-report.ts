import { z } from "zod";

const result = z.object({
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  id: z.string().regex(/^S\d{3}$/),
  step: z.number().int().nonnegative(),
  group: z.string().min(1),
  outcome: z.enum(["pass","missing","multiple","provider","unavailable","proposal","contradiction","incomplete"]),
  calls: z.array(z.string().min(1)),
  routes: z.array(z.string()),
  errors: z.array(z.number().int()),
  ms: z.number().int().nonnegative().nullable(),
  proposal: z.boolean(),
  answer: z.string().optional(),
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
