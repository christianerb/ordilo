import { berlinDay, nextBerlinMidnight, startOfBerlinDay, weekdays } from "@/lib/berlin-date";
function taskDay(time: number, day: string) {
  const lower = day.toLowerCase();
  if (lower === "übermorgen") return berlinDay(new Date(nextBerlinMidnight(nextBerlinMidnight(time))));
  return berlinDay(new Date(lower === "morgen" ? nextBerlinMidnight(time) : time));
}

export function reminderTime(time: number, amount?: string, unit?: string, day?: string, hour?: string, minute?: string) {
  let at: number;
  if (amount && unit) {
    at = time + Number(amount) * (/^stunde/i.test(unit) ? 3600000 : 60000);
  } else {
    const start = day?.toLowerCase() === "morgen" ? nextBerlinMidnight(time) : startOfBerlinDay(time);
    // Leave ambiguous or missing local times on clock-change days to the conversation.
    if (nextBerlinMidnight(start) - start !== 86400000) return;
    at = start + Number(hour) * 3600000 + Number(minute ?? 0) * 60000;
  }
  if (Number.isFinite(at)) return new Date(at).toISOString();
}

// An explicit correction to a live draft. Never turn a bare day into a proposal.
export function draftDay(text: string, received: string) {
  const match = /^(?:(?:nee?|nein|doch|korrektur)[, ]+)?(mach daraus (?:bitte )?|lieber |doch |verschieb(?:e)? (?:das |es )?(?:bitte )?auf )?(heute|morgen|übermorgen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)( passt besser| ist besser)?[.!]*$/iu.exec(text.trim());
  if (!match || (!match[1] && !match[3])) return;
  const time = Date.parse(received);
  if (!Number.isFinite(time)) return;
  const name = match[2].toLowerCase();
  const weekday = weekdays.indexOf(name);
  if (weekday < 0) return taskDay(time, name);
  return nextWeekday(weekday, time);
}

export function nextWeekday(weekday: number, time: number, extraWeeks = 0) {
  const day = new Date(berlinDay(new Date(time)));
  day.setUTCDate(day.getUTCDate() + ((weekday - day.getUTCDay() + 7) % 7 || 7) + 7 * extraWeeks);
  return day.toISOString().slice(0,10);
}
