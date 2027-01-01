import "server-only";
import { chatClient } from "@/lib/ai/chat-client";
import { GENERAL_MODEL } from "@/lib/ai/models";
import { withUsageScope } from "@/lib/analytics/api-usage";
import { masked } from "./conversation";

// Conservative fallback for legacy paths and transient messages. The interpreter
// decides retention from meaning. Nothing here may relax the check: a match
// only ever withholds context, it never grants access to anything.
export function onceWish(input: string) {
  return /(?:^|[\s,.:;!?–-])(?:(?:bitte\s+)?(?:nicht (?:merken|speichern|aufschreiben)|ohne gedächtnis)|(?:merk(?:e)?|behalte)\s+(?:dir|das|dies(?:e nachricht)?)[\sA-Za-zÄÖÜäöü]*?\s+nicht|verg(?:iss|ess)e?\s+(?:das|dies(?:e nachricht)?)(?![^.!?]{0,40}\bnicht\b)|nichts davon merken|(?:speicher|schreib)(?:e|st)?\s+(?:das|dies(?:e nachricht)?)[^.,;:!?]*?\bnicht\b|(?:please\s+)?don'?t\s+(?:remember|save|store)(?:\s+(?:this|it))?|no\s+(?:me\s+)?(?:lo\s+)?(?:recuerdes|memorices)|non\s+(?:ricordarlo|memorizzarlo))(?=$|[\s,.:;!?–-])/iu.test(input);
}

// Never replay a one-off message through the regular agent, even on provider failure.
export function temporaryRequest(input: string) {
  const match = /(?:^|[\s,.:;!?–-])(?:(?:das|dies(?:e nachricht)?)\s+)?(?:bitte\s+)?(?:nicht (?:merken|speichern)|ohne gedächtnis|temporärer chat)(?=$|[\s,.:;!?–-])/iu.exec(input);
  if (!match) return;
  // An embedded negation can be part of the actual question. Preserve
  // its meaning while keeping the entire turn isolated from learning.
  if (match.index && input.slice(match.index + match[0].length).trim()) return input.trim();
  return (input.slice(0, match.index) + " " + input.slice(match.index + match[0].length))
    .replace(/^[\s,:;.!?–-]+|[\s,:;–-]+$/gu, "").trim();
}

export async function temporaryAnswer(actor: string, input: string, unavailable?: () => void) {
  if (!input) return "Schreib „Bitte nicht merken“ und deine Frage in derselben Nachricht. Das gilt nur für diese Nachricht. Frühere Einträge bleiben bestehen.";
  try {
    const response = await withUsageScope({ userId: actor, operation: "chat" }, () =>
      chatClient(12000).responses.create({
        model: GENERAL_MODEL, store: false, max_output_tokens: 500, reasoning: { effort: "none" },
        instructions: "Du bist Ordilo. Antworte kurz auf die einzelne Frage. Du hast keinen Zugriff auf frühere Nachrichten, Familienwissen, Dokumente, aktuelle Daten oder Werkzeuge. Du kannst keine Aktionen ausführen oder bestätigen. Erfinde keine persönlichen Fakten. Versprich keine Löschung oder Vertraulichkeit.",
        input: masked(input),
      }));
    const answer = response.output_text?.trim();
    if (response.status === "completed" && answer && answer.length <= 3500)
      return answer + "\n\nNur für diese Antwort. Kein Eintrag im Ordilo-Gedächtnis, keine Aktion. Die Nachricht bleibt im WhatsApp-Chat.";
  } catch {
    // No provider error payloads in logs.
  }
  unavailable?.();
  return "Ich konnte die Frage gerade nicht beantworten. Ich habe sie nicht ins Ordilo-Gedächtnis übernommen.";
}
