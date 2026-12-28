import type { conversationWindow } from "./conversation";

const clock = /\b(?:[01]?\d|2[0-3]):[0-5]\d\b/gu;
const separator = /^\s*(?:Uhr\s*)?(?:[-–—]|bis)\s*$/iu;
const dateOnly = /^(?:am )?\d{1,2}\.\d{1,2}(?:\.\d{4}|\.)?$/iu;
export const calendarConfirmation = /^(?:(?:ja|ok(?:ay)?|genau|bitte|passt)[, ]*)*(?:trag(?:e)? (?:das|es) (?:bitte )?ein|(?:bitte )?eintragen)?[.!]?$/iu;

function singleRange(text: string) {
  const times = [...text.matchAll(clock)];
  if (times.length !== 2) return;
  const [first, last] = times;
  if (!separator.test(text.slice(first.index + first[0].length, last.index))) return;
  const start = first[0].padStart(5, "0");
  const end = last[0].padStart(5, "0");
  if (start < end) return { start, end };
}

// Repair missing endpoints only for a new event or its draft. Require the exact
// same range in a user message and the reply, never just in a web result.
export function calendarRange<T extends { start: string | null; end: string | null }>(
  proposal: T, current: string, window: ReturnType<typeof conversationWindow>, afterLookup = false,
) {
  if (afterLookup && (proposal.start || proposal.end)) {
    // Even a complete model range can be opening hours from the public result.
    // Null leaves an existing draft unchanged and a new event all-day.
    const continuation = dateOnly.test(current.trim()) || calendarConfirmation.test(current.trim());
    const userText = continuation ? window.previous?.question ?? "" : current;
    const times = [...userText.matchAll(/\b([01]?\d|2[0-3])(?::([0-5]\d)\b| *Uhr\b)/giu)]
      .map(([, hour, minute]) => hour.padStart(2, "0") + ":" + (minute ?? "00"));
    if (proposal.start && !times.includes(proposal.start)) proposal = { ...proposal, start: null, end: null };
    else if (proposal.end && !times.includes(proposal.end)) proposal = { ...proposal, end: null };
  }
  if ((proposal.start && proposal.end) || !window.previous) return proposal;
  const date = dateOnly.test(current.trim());
  if (!date && !calendarConfirmation.test(current.trim())) return proposal;

  let index = window.recent.length - 1;
  let reply = window.previous.answer;
  // Step back through consecutive date questions only. A new subject,
  // another time or a correction breaks the link to the original range.
  if (date) {
    if (!/\b(?:Datum|welche[mnr]? Tag)\b/iu.test(reply)) return proposal;
    while (index >= 0 && calendarConfirmation.test(window.recent[index].text.trim())) {
      const earlier = window.dialogue?.[index]?.answer;
      index--;
      if (earlier && singleRange(earlier)) {
        reply = earlier;
        break;
      }
    }
  }
  const supplied = singleRange(window.recent[index]?.text ?? "");
  const echoed = singleRange(reply);
  if (!supplied || supplied.start !== echoed?.start || supplied.end !== echoed.end ||
      (proposal.start && proposal.start !== supplied.start) || (proposal.end && proposal.end !== supplied.end)) return proposal;
  return { ...proposal, ...supplied };
}
