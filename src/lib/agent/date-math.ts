import { berlinDay, nextBerlinMidnight, startOfBerlinDay } from "@/lib/berlin-date";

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

export function nextWeekday(weekday: number, time: number, extraWeeks = 0) {
  const day = new Date(berlinDay(new Date(time)));
  day.setUTCDate(day.getUTCDate() + ((weekday - day.getUTCDay() + 7) % 7 || 7) + 7 * extraWeeks);
  return day.toISOString().slice(0,10);
}
