import "server-only";
import { z } from "zod";
import { chatClient } from "@/lib/ai/chat-client";
import { CHAT_MODEL } from "@/lib/ai/models";
import { withUsageScope } from "@/lib/analytics/api-usage";
import { berlinDay } from "@/lib/berlin-date";
import { plannedIntent } from "./contracts";
import type { AgentServices } from "./run";

const batch = z.strictObject({ requests: z.array(plannedIntent.required()) });

export async function planTurn(actor: string, input: Parameters<AgentServices["plan"]>[0]) {
  const { text, received, previous } = input;
  const ai = chatClient(15_000);
  const response = await withUsageScope({ userId: actor, operation: "chat" }, () => ai.responses.create({
    model: CHAT_MODEL, store: false, reasoning: { effort: "low" }, max_output_tokens: 1000,
    instructions: `Du bist Ordilo. Heute ist ${berlinDay(new Date(received))} in Berlin.
Plane nur die aktuelle Nachricht zu offenen Familienaufgaben. previous dient nur als Kontext.
Pro Anliegen ein Eintrag in Reihenfolge, bei mehr als fünf ein leeres Array.
Wähle tone compact für knappe Listen oder agenda für Tagesfragen. purpose task für Aufgaben.
Für Dank (thanks), Begrüßung (hello), Prioritäten (priority), Herkunft (why), Uhrzeiterinnerungen (clock)
und nicht unterstützte Themen (unsupported) immer action clarify und den passenden purpose setzen.
Keine Prioritäten, Uhrzeiten, Zuständigkeiten, Kalender, Löschungen, Bestätigungen oder Ausführungen.
Im Zweifel clarify. Nur bei explizitem Änderungswunsch create, update oder complete.
match ist ein Teil des bisherigen Titels, title nur der gewünschte neue Titel. due ist das neue Datum.
clearDue nur bei ausdrücklichem Entfernen der Frist. from und through filtern bestehende Aufgaben inklusiv.
Daten YYYY-MM-DD. Ungenutzte Felder null. Erfinde keine Angaben.`,
    input: JSON.stringify({ text, previous }),
    text: { format: { type: "json_schema", name: "ordilo_plan", strict: true, schema: z.toJSONSchema(batch) } },
  }));
  return batch.parse(JSON.parse(response.output_text)).requests;
}
