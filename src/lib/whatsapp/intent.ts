import "server-only";
import OpenAI from "openai";
import { z } from "zod";
import { REASONING_MODEL } from "@/lib/ai/models";
import { meteredOpenAIFetch, withUsageScope } from "@/lib/analytics/api-usage";
import { berlinDay } from "@/lib/berlin-date";

const intent = z.strictObject({
  action: z.enum(["list", "create", "update", "complete", "clarify", "multiple"]),
  match: z.string().nullable(), title: z.string().nullable(),
  due: z.string().nullable(), from: z.string().nullable(), through: z.string().nullable(),
});

export async function understand(actor: string, received: string, text: string, previous?: string) {
  const ai = new OpenAI({ fetch: meteredOpenAIFetch, maxRetries: 0, timeout: 15000 });
  const result = await withUsageScope({ userId: actor, operation: "chat" }, () => ai.responses.create({
    model: REASONING_MODEL, store: false, reasoning: { effort: "low" }, max_output_tokens: 800,
    instructions: `Ordilo verwaltet offene Familienaufgaben. Heute ist ${berlinDay(new Date(received))} in Berlin.
Extrahiere genau einen Wunsch. Erinnerungswunsch = create. title ist der neue Titel, match nur der
gesuchte bisherige Titel oder ein eindeutiger Teil davon. due ist das gewünschte neue Datum.
from und through sind inklusive Datumsfilter für die Suche nach bestehenden Aufgaben.
Alle Daten als YYYY-MM-DD. Ungenutzte Felder null. Keine Daten erfinden.
Bei unklaren, fachfremden oder nicht unterstützten Wünschen sowie Bestätigungen clarify.
Bei mehreren Wünschen multiple. previous ist nur Kontext für eine Rückfrage, text ist die aktuelle Nachricht.`,
    input: JSON.stringify({ previous, text }),
    text: { format: { type: "json_schema", name: "task_intent", strict: true, schema: z.toJSONSchema(intent) } },
  }));
  return intent.parse(JSON.parse(result.output_text));
}
