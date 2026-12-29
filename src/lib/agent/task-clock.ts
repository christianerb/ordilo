import { berlinDay, nextBerlinMidnight } from "@/lib/berlin-date";

const time = /\b([01]?\d|2[0-3])(?::([0-5]\d)(?:\s*Uhr)?|\s*Uhr)\b/giu;

export function singleClockTime(title: string) {
  const times = [...title.matchAll(time)];
  if (times.length === 1) return times[0][1].padStart(2, "0") + ":" + (times[0][2] ?? "00");
}

export function hasClockTime(title: string) {
  return title.match(time) !== null;
}

export function clockCorrection(text: string) {
  const match = /^(?:(?:ach )?(?:nee?|nein|doch|korrektur)[, ]+)?(?:lieber |doch |besser )?(?:um )?((?:[01]?\d|2[0-3])(?::[0-5]\d)?)(?:\s*Uhr)?(?: bitte)?[.!]*$/iu.exec(text.trim());
  if (!match || (!match[1].includes(":") && !/uhr/i.test(text))) return;
  return match[1] + " Uhr";
}

export function retimeTitle(title: string, value: string) {
  const hits = [...title.matchAll(time)];
  if (hits.length > 1) return;
  const rest = title.replace(time, "");
  if (/\d|\b(?:bis|ab|zwischen|gegen|halb|viertel|mittags|abends|morgens|nachmittags|vormittags|uhr)\b/iu.test(rest)) return;
  const next = hits.length ? title.replace(time, value) : title + (value.endsWith(" Uhr") ? " um " : " · ") + value;
  return next.length <= 200 ? next : undefined;
}

// An explicit return to a draft can cross a topic change. Bare times cannot.
export function draftFollowUp(text: string, received: string) {
  const match = /^(?:zurück zu(?:r| der| meiner) (?:letzten )?aufgabe|noch mal zur aufgabe)[,:. ]+(.+)$/iu.exec(text.trim());
  const rest = match?.[1] ?? text;
  const dated = /^(?:(?:ach )?(?:nee?|nein|doch|lieber)[, ]+)?(heute|morgen) (.+)$/iu.exec(rest.trim());
  const value = dated?.[2] ?? rest;
  const due = dated ? berlinDay(new Date(dated[1].toLowerCase() === "morgen"
    ? nextBerlinMidnight(Date.parse(received)) : received)) : undefined;
  const time = clockCorrection(value);
  if (time) return { resume: !!match, due, time };
  const half = /^(?:(?:ach )?(?:nee?|nein|doch)[, ]+)?(?:lieber |doch |besser )?(?:um )?halb (eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf)(?: bitte)?[.!]*$/iu.exec(value.trim());
  if (!half) return;
  const hour = ["eins","zwei","drei","vier","fünf","sechs","sieben","acht","neun","zehn","elf","zwölf"].indexOf(half[1].toLowerCase());
  return { resume: !!match, due, halfHour: hour };
}

export function resolveDraftClock(change: NonNullable<ReturnType<typeof draftFollowUp>>, title: string) {
  if (change.time) return change.time;
  const current = singleClockTime(title);
  if (!current || change.halfHour === undefined) return;
  const minutes = Number(current.slice(0,2))*60 + Number(current.slice(3));
  const hour = [change.halfHour, change.halfHour+12].find(h => Math.abs(h*60+30-minutes) <= 120);
  if (hour !== undefined) return hour.toString().padStart(2,"0")+":30 Uhr";
}
