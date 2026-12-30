const time = /\b([01]?\d|2[0-3])(?::([0-5]\d)(?:\s*Uhr)?|\s*Uhr)\b/giu;

// Titles stay verbatim. Normalize a working copy only for comparing
// clock hints. Unicode decimal digits occur in contiguous sets of ten.
function normalizeDigits(value: string) {
  return value.replace(/：/gu, ":").replace(/\p{Nd}/gu, d => {
    const n = d.codePointAt(0)!;
    if (n <= 57) return d;
    let zero = n;
    while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero--;
    return String((n - zero) % 10);
  });
}

const hint = /(?<![\p{N}:])(\d{1,2})(?::(\d{2}))?(?:\s*(Uhr|[ap]\.?m\.?)(?!\p{L}))?(?![\p{N}:])/giu;
// Either side of a shared clock unit may be a bare hour. Treat a short
// word between two numbers as an ambiguous range in any language.
const rangeBefore = /\d\s*(?:[–—−~,\/-]|\p{L}{1,10})\s*$/u;
const rangeAfter = /^\s*(?:[–—−~,\/+\-]|\p{L}{1,10})\s*\d/u;
// An explicit point-time preposition separates an item number from its
// time. A second full clock elsewhere still disqualifies the entire hint.
const pointPrefix = /(?:^|\s)(?:um|at)\s+$/iu;

function clockMarker(suffix: string | undefined, tail: string) {
  // A lower-case "am" introducing a word may be a preposition.
  return suffix === "am" && /^\s+\p{L}/u.test(tail) ? undefined : suffix?.toLowerCase();
}

export function singleClockTime(title: string) {
  const clean = normalizeDigits(title);
  let found: string | undefined;
  for (const match of clean.matchAll(hint)) {
    const [full, h, m, suffix] = match;
    const tail = clean.slice(match.index! + full.length);
    const marker = clockMarker(suffix, tail);
    if (!m && !marker) continue;
    const lead = clean.slice(0, match.index);
    if (found || Number(m) > 59 || (rangeBefore.test(lead) && !pointPrefix.test(lead)) || rangeAfter.test(tail) ||
        /^\s*(?:Z\b|(?:UTC|GMT|CET|CEST)\b)/iu.test(tail)) return;
    let hours = Number(h);
    if (suffix && !marker && hours === 12) return;
    if (marker && marker !== "uhr") {
      if (hours < 1 || hours > 12) return;
      hours = hours % 12 + (marker.startsWith("p") ? 12 : 0);
    }
    if (hours > 23) return;
    found = String(hours).padStart(2, "0") + ":" + (m ?? "00");
  }
  return found;
}

export function hasClockTime(title: string) {
  return singleClockTime(title) !== undefined || title.match(time) !== null;
}

export function retimeTitle(title: string, value: string) {
  // The legacy replacement only handles the original 24-hour notation.
  if (normalizeDigits(title) !== title) return;
  for (const match of title.matchAll(hint)) {
    const marker = clockMarker(match[3], title.slice(match.index! + match[0].length));
    if (marker && marker !== "uhr") return;
  }
  const hits = [...title.matchAll(time)];
  if (hits.length > 1) return;
  const rest = title.replace(time, "");
  if (/\d|\b(?:bis|ab|zwischen|gegen|halb|viertel|mittags|abends|morgens|nachmittags|vormittags|uhr)\b/iu.test(rest)) return;
  const next = hits.length ? title.replace(time, value) : title + (value.endsWith(" Uhr") ? " um " : " · ") + value;
  return next.length <= 200 ? next : undefined;
}
