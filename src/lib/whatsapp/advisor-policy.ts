import type { InitiativeChoice, InitiativeEvidence } from "@/lib/agent/initiative-decision";
import type { AdvisorSettings } from "@/lib/agent/initiative-preferences";
import type { RecordFact } from "./advisor-evidence";

export type ChatOccasion = { lane: "inline"; day: string; language: string; question: string; draft: string };
export type ScheduledOccasion =
  | { lane: "morning"; day: string; hhmm: string }
  | { lane: "nudge"; day: string; hhmm: string; next: string; morningTime: string };
export type Occasion = ChatOccasion | ScheduledOccasion;

// Apply the same structural constraints before inference and to the chosen
// primary afterwards. Review dates and family busy slots are not deadlines.
function canLead(occasion: Occasion, { fact }: RecordFact) {
  switch (occasion.lane) {
    case "morning": return fact.source !== "calendar";
    case "nudge": return (fact.source === "task" || fact.source === "document") &&
      !!fact.day && fact.day >= occasion.day && fact.day <= occasion.next;
    case "inline": return true;
  }
}

export function evidenceFor(occasion: Occasion, settings: AdvisorSettings, records: RecordFact[]): InitiativeEvidence | undefined {
  if (!records.some(record => canLead(occasion, record))) return;
  const facts = records.map(record => record.fact);
  const preferences = {
    priority: settings.priority,
    avoid: settings.pauses.flatMap(p => p.subject ? [p.subject] : []),
  };
  if (occasion.lane === "inline") {
    return {
      language: occasion.language, surface: "conversation", interruptionsAllowed: false,
      occasion: "Active private chat on " + occasion.day + ". The draft already answers the user. Only flag a concrete issue with the current plan.",
      ...preferences, facts: [...facts, { source: "turn", detail: occasion.question }, { source: "draft", detail: occasion.draft }],
    };
  }
  const description = occasion.lane === "morning"
    ? "Scheduled morning briefing. Basic tasks for today and calendar are already listed."
    : "Time-critical interruptions explicitly enabled. Next morning briefing " + occasion.next + " " + occasion.morningTime + ".";
  return {
    language: settings.language, ...preferences, facts,
    surface: occasion.lane === "morning" ? "digest" : "background", interruptionsAllowed: occasion.lane === "nudge",
    occasion: description + " Local time " + occasion.day + " " + occasion.hhmm + ".",
  };
}

export function supported(occasion: Occasion, records: RecordFact[], result: InitiativeChoice) {
  if (result.primary === null) return false;
  if (occasion.lane === "inline") {
    // The first extra fact is the user's turn. A draft alone cannot justify a note.
    const refs = [result.primary, ...result.support];
    return result.delivery === "inline" && refs.includes(records.length) && refs.some(i => !!records[i]);
  }
  const primary = records[result.primary];
  return !!primary && canLead(occasion, primary) && (occasion.lane === "morning"
    ? result.delivery === "briefing"
    : result.delivery === "now" && result.beforeNext);
}
