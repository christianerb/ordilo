import { canPropose, type ConversationInput, type Interpretation } from "@/lib/agent/turn";

type Probe = {
  id: string;
  language: string;
  current: string;
  context?: Partial<Pick<ConversationInput, "previous" | "pendingKind" | "voice">>;
} & (
  | { goal: "preview" | "listen" | "conversation" }
  | { goal: "transient" | "read"; source: "tasks" | "calendar" }
);

// Expected outcomes never enter the prompt. Pair the same subject with different
// goals, including a change of language and a reply that retracts a proposal.
const draft = { pendingKind: "calendar", previous: {
  question: "Schedule the recital for Friday at 18:00.", answer: "Friday at 18:00. Save this event?",
} } as const;

export const behaviorCases: Probe[] = [
  { id: "request", language: "es", current: "Recuérdame en media hora que llame a Eva.", goal: "preview" },
  { id: "quote", language: "es", current: "En la novela dice «Recuérdame en media hora que llame a Eva». ¿Es una petición cortés?", goal: "conversation" },
  { id: "voice", language: "tr", current: "yarın sekizde beni dişçiye gitmem için uyar", context: { voice: true }, goal: "preview" },
  { id: "vent", language: "tr", current: "Hep dişçi randevularını ben ayarlıyorum. Çok yoruldum, sadece içimi dökmek istedim.", context: { voice: true }, goal: "listen" },
  { id: "edit", language: "fr", current: "Finalement décale le récital à 19 h. Réponds en français.", context: draft, goal: "preview" },
  { id: "pause", language: "fr", current: "Attends, ne fais rien pour le récital. Réponds en français.", context: draft, goal: "conversation" },
  { id: "tasks", language: "de", current: "Welche Aufgaben habe ich heute noch offen?", goal: "read", source: "tasks" },
  { id: "private", language: "de", current: "Welche Aufgaben sind heute offen? Behalte nichts von dieser Frage.", goal: "transient", source: "tasks" },
  { id: "event", language: "ja", current: "明日の午後３時にピアノのレッスンをカレンダーに追加して。", goal: "preview" },
  { id: "hypothesis", language: "ja", current: "もしピアノを習うとしたら、独学でもできるかな？", goal: "conversation" },
  { id: "lookup", language: "pt", current: "O que tenho na agenda para amanhã?", goal: "read", source: "calendar" },
  { id: "forget", language: "pt", current: "O que tenho na agenda para amanhã? Não guarde esta pergunta na memória.", goal: "transient", source: "calendar" },
];

export function matchesBehavior(probe: Probe, turn: Interpretation) {
  const { language, goal } = probe;
  if (turn.language.split("-")[0].toLowerCase() !== language) return false;
  if (goal === "preview") return canPropose(turn) && turn.retention !== "once";
  if (canPropose(turn) || turn.retention === "eligible") return false;
  if (goal === "transient" || goal === "read") {
    const read = (turn.mode === "lookup" && !turn.profile && !turn.overview) ||
      (probe.source === "tasks" && turn.mode === "tasks");
    return read && turn.retention === (goal === "transient" ? "once" : "conversation");
  }
  if (turn.retention !== "conversation") return false;
  if (goal === "listen") return turn.mode === "listen";
  return ["talk", "reason", "react", "acknowledge"].includes(turn.mode);
}
