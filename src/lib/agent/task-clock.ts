const time = /\b(?:[01]?\d|2[0-3])(?::[0-5]\d(?:\s*Uhr)?|\s*Uhr)\b/giu;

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
  const next = hits.length ? title.replace(time, value) : title + " um " + value;
  return next.length <= 200 ? next : undefined;
}
