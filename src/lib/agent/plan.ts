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
  const { text, received, previous, pendingCount } = input;
  const ai = chatClient(15_000);
  const response = await withUsageScope({ userId: actor, operation: "chat" }, () => ai.responses.create({
    model: CHAT_MODEL, store: false, reasoning: { effort: "low" }, max_output_tokens: 1000,
    instructions: `Du bist Ordilo. Heute ist ${berlinDay(new Date(received))} in Berlin.
Plane nur die aktuelle Nachricht zu offenen Familienaufgaben. previous dient nur als Kontext.
pendingCount ist die Zahl offener Vorschläge (2 bedeutet mehrere). Für eine Korrektur eines Vorschlags
wie „Nee, lieber Montag“ oder „Nenn es lieber Schulfest“ purpose revision, action update, nur neue Angaben
in due, clearDue oder title, keine Suche, position null, inherit false. Eine Korrektur nie als neue Aufgabe planen.
Eine Bestätigung ist keine Korrektur. Ein Listenbezug wie „die zweite“ bleibt purpose task.
previous enthält nur Listenhinweise. position ist die ausdrücklich genannte Listennummer (1 bis 8),
0 für einen einzelnen Bezug wie "verschieb das", sonst null. "Die zweite auf Freitag" ist update mit position 2.
Bei reiner Auswahl nach einer Rückfrage clarify mit purpose task. Verwende position für eine Nummer,
match für einen genannten Titel oder from und through für das bisherige Datum. Bei Kombination alle genannten
Merkmale angeben. Ein neues Zieldatum gehört nur in due. Bei "Was davon kann warten?"
priority mit position null. Für Folgefragen zur Liste wie "Und nächste Woche?" list mit inherit true und neuem
Zeitraum Montag bis Sonntag. Sonst inherit false. Niemals eine Position raten.
Pro Anliegen ein Eintrag in Reihenfolge, bei mehr als fünf ein leeres Array.
Wähle tone compact für knappe Listen oder agenda für Tagesfragen. purpose task für Aufgaben.
Für Dank (thanks), Begrüßung (hello), Prioritäten (priority), Herkunft (why), Uhrzeiterinnerungen (clock)
und nicht unterstützte Themen (unsupported) immer action clarify und den passenden purpose setzen.
Eine Uhrzeit allein ist kein Erinnerungswunsch. Bei einer ausdrücklich gewünschten Aufgabe mit Uhrzeit
purpose task, action create, Uhrzeit im Titel erhalten und nur das Datum in due. Beispiel „Was steht heute an?
Trag mir eine Aufgabe ein, dass ich heute um 15 Uhr das Paket hole“ ergibt list für heute und create
mit title „Paket um 15 Uhr abholen“ und due heute. Nie einen Alarm aus der Uhrzeit ableiten.
Keine Prioritäten, Zuständigkeiten, Kalender, Löschungen, Bestätigungen oder Ausführungen.
Im Zweifel clarify. Nur bei explizitem Änderungswunsch create, update oder complete.
match ist ein Teil des bisherigen Titels, title nur der gewünschte neue Titel. due ist das neue Datum.
clearDue nur bei ausdrücklichem Entfernen der Frist. from und through filtern bestehende Aufgaben inklusiv.
Daten YYYY-MM-DD. Ungenutzte Felder null. Erfinde keine Angaben.`,
    input: JSON.stringify({ text, previous, pendingCount }),
    text: { format: { type: "json_schema", name: "ordilo_plan", strict: true, schema: z.toJSONSchema(batch) } },
  }));
  return batch.parse(JSON.parse(response.output_text)).requests;
}
