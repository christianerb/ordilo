import type { conversationWindow } from "./conversation";

const range = /(?<![\p{L}\d.:])(?:(von|um) )?([01]?\d|2[0-3])(?::([0-5]\d))?\s*(Uhr)?\s*(bis|[-–—])\s*([01]?\d|2[0-3])(?::([0-5]\d))?\s*(Uhr)?(?![\p{L}\d:]|\.\d)/giu;
const clock = /(?<![\d.:])\b([01]?\d|2[0-3])(?::([0-5]\d)\b| *Uhr\b)/giu;
const cancelled = /\b(?:ganztägig|ohne uhrzeit|(?:uhr)?zeit (?:ist )?(?:noch )?(?:offen|egal|unklar)|vergiss|abgesagt|abbrechen|anderes thema|doch nicht)\b/iu;
const time = (hour: string, minute?: string) => hour.padStart(2, "0") + ":" + (minute ?? "00");
function singleRange(text: string) {
  if (cancelled.test(text)) return;
  const pairs = [...text.matchAll(range)];
  if (pairs.length !== 1) return;
  const [whole, prefix, from, m1, unit1, separator, to, m2, unit2] = pairs[0];
  // Bare ranges like a street number are not clock evidence.
  if (!prefix && !m1 && !m2 && !unit1 && !unit2 && separator.toLowerCase() !== "bis") return;
  if (text.replace(whole, " ").match(clock)) return;
  const start = time(from, m1);
  const end = time(to, m2);
  if (start < end) return { start, end };
}

// Only the model links turns. Code checks the cited position, time evidence
// and contradictions. Negative evidence can veto a range but cannot select one.
function userTimes(text: string) {
  const supplied = singleRange(text);
  if (supplied) return [supplied.start, supplied.end];
  const times = [...text.matchAll(clock)].map(([, hour, minute]) => time(hour, minute));
  if (times.length || text.match(range)) return times;
  const hour = /\b(?:um|ab) ([01]?\d|2[0-3])\b(?![.:]\d)/iu.exec(text);
  return hour ? [time(hour[1])] : [];
}

type Window = ReturnType<typeof conversationWindow>;

function citedTurn(current: string, window: Window, origin?: number) {
  if (!origin || !Number.isInteger(origin) || origin < 1 || origin > window.recent.length ||
      !window.previous || cancelled.test(current) || userTimes(current).length || current.match(range)) return;
  const index = window.recent.length - origin;
  const source = window.recent[index];
  if (cancelled.test(source.text)) return;
  for (const turn of window.recent.slice(index + 1)) {
    if (cancelled.test(turn.text) || userTimes(turn.text).length || turn.text.match(range)) return;
  }
  // Dialogue may retain an older correction in place of another turn.
  // Align it to recent by provenance rather than trusting a parallel index.
  const start = window.dialogue?.findIndex(t => t.at === source.at && t.text === source.text);
  if (start === -1) return;
  const linked = window.dialogue?.slice(start);
  if (linked?.some((t,i) => t.state === "withdrawal" || (i > 0 && t.state === "correction"))) return;
  return { text:source.text, replies: [window.previous.answer, ...(linked ?? []).map(t => t.answer ?? "")] };
}

export function calendarRange<T extends { start: string | null; end: string | null }>(
  proposal: T, current: string, window: Window, afterLookup = false, timeOrigin?: number,
) {
  const cited = citedTurn(current, window, timeOrigin);
  if (afterLookup && (proposal.start || proposal.end)) {
    // A public search result is never evidence for an appointment time.
    const times = cancelled.test(current) ? [] : userTimes(cited?.text ?? current);
    if (proposal.start && !times.includes(proposal.start)) proposal = { ...proposal, start:null, end:null };
    else if (proposal.end && !times.includes(proposal.end)) proposal = { ...proposal, end:null };
  }
  if (!cited || (proposal.start && proposal.end)) return proposal;
  const supplied = singleRange(cited.text);
  if (!supplied || (proposal.start && proposal.start !== supplied.start) ||
      (proposal.end && proposal.end !== supplied.end)) return proposal;
  // Missing values require both a user source and an independent echo.
  const echoed = cited.replies.some(reply => {
    const pair = singleRange(reply);
    return pair?.start === supplied.start && pair.end === supplied.end;
  });
  return echoed ? { ...proposal, ...supplied } : proposal;
}

// A lexical miss after a web lookup may be a spoken time in any language.
// Require independent agreement before restoring any removed field.
export async function checkedCalendarRange<T extends { start: string | null; end: string | null }>(
  actor: string, proposal: T, current: string, window: Window, afterLookup: boolean, timeOrigin?: number,
): Promise<T | undefined> {
  const checked = calendarRange(proposal, current, window, afterLookup, timeOrigin);
  if (!afterLookup || ((!proposal.start || proposal.start === checked.start) &&
      (!proposal.end || proposal.end === checked.end))) return checked;

  const cited = citedTurn(current, window, timeOrigin);
  const later = cited && timeOrigin ? [...window.recent.slice(window.recent.length - timeOrigin + 1).map(t => t.text), current] : [];
  const { readTimeEvidence } = await import("./calendar-evidence");
  const evidence = await readTimeEvidence(actor, cited?.text ?? current, later);
  if (evidence === null) return checked;
  if (!evidence || evidence === "uncertain" || evidence.start !== proposal.start ||
      (evidence.end && evidence.end !== proposal.end)) return;
  return { ...proposal, start: evidence.start, end: evidence.end };
}
