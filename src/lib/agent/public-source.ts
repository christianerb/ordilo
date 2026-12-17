import { isSafePublicSourceUrl } from "@ordilo/chat-contract";

export const restricted = /^(?:log(?:in|out|on)|sign(?:in|up|out)|sso|oauth\d*|auth|authenticate|authentication|authorize|authorization|account|admin|register|registration|password|passwort|konto|anmeld.*|abmeld.*|einlogg.*|auslogg.*|registrier.*|delete|unsubscribe|confirm|cancel|checkout|cart|warenkorb|order|bestell.*|pay|payment|book|buche|buchen|reserv(?:e|ation|ations|ier.*)|stornier.*)$/;
export const transaction = /(?:login|logout|signin|signup|checkout|booknow|booking|buchung|jetztbuchen|reservierung|reservation)/;

export function publicPage(url: string) {
  if (!isSafePublicSourceUrl(url) || !/^https:\/\/[^/\\?#@]+(?:\/[^?#\\]*)?$/i.test(url) || /\s/.test(url)) return false;
  const { hostname, pathname, port } = new URL(url);
  if (port || hostname.length > 253 ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(hostname) ||
      /\.(?:arpa|onion|lan|home|corp|intranet|test|invalid|example|localhost|local|internal)$/.test(hostname)) return false;
  let path;
  try { path = decodeURIComponent(pathname).normalize("NFKC"); } catch { return false; }
  if (!/^\/[\p{L}\p{M}\d._~ /-]*$/u.test(path) || /%2f/i.test(pathname)) return false;
  const words = (hostname + path).toLowerCase().split(/[._~ /-]+/);
  return !words.some(word => restricted.test(word)) &&
    !transaction.test(words.join(""));
}

export function canonical(url: string) {
  if (!isSafePublicSourceUrl(url)) return url;
  const parsed = new URL(url);
  if (parsed.search && [...parsed.searchParams.keys()].every(key => /^(?:utm_(?:source|medium|campaign|term|content|id|source_platform|creative_format|marketing_tactic)|trk)$/.test(key))) {
    parsed.search = "";
  }
  return parsed.href;
}

// Only public collection reads. No arbitrary routes, identifiers or query payloads.
export function publicDataUrl(page: string, value: string) {
  if (value.length > 350 || !URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.origin !== new URL(page).origin || url.username || url.password || url.hash ||
      !publicPage(url.origin + url.pathname)) return false;
  if (!/^\/(?:api\/|data\/)(?:v\d{1,2}\/)?(?:articles|news|posts|events|exhibitions|locations|products|prices|items|quotes|results|schedule|opening-hours|timetable|weather|forecast|ferien|termine|preise|veranstaltungen)(?:\.json)?\/?$/i.test(url.pathname)) return false;
  const seen = new Set<string>();
  for (const [key, val] of url.searchParams) {
    if (seen.has(key)) return false;
    seen.add(key);
    if (/^(page|offset|limit|year|month|day)$/.test(key) && /^\d{1,4}$/.test(val)) continue;
    if (/^(lang|locale)$/.test(key) && /^[a-z]{2}(?:-[A-Z]{2})?$/.test(val)) continue;
    return false;
  }
  return true;
}
