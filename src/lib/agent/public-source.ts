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

// Candidates come from observed GETs, never from model-supplied URLs.
// Reject session, transaction and action routes before any network request.
const unsafeRoute = /(?:auth|sign(?:in|up|out)|log(?:in|out|on)|register|password|passwort|session|token|secret|apikey|private|account|oauth|anmeld|einlogg|registrier|payment|checkout|reserv|buchung|buchen|booknow|booking|order|warenkorb|bestell|unsubscribe|confirm|delete|remove|update|create|cancel|activate|submit|purchase|stornier|webhook|callback|redirect)/i;
const unsafeSegment = /^(?:book|buy|pay|cart|orders?|tickets?shop|korb|add|set|save|send|post|write|edit|reset|join|subscribe|me|profile|users?|admin|sso|graphql|rpc|proxy|track|pixel|collect|analytics|telemetry)$/i;

export function publicDataUrl(page: string, value: string, crossOrigin = false) {
  if (value.length > 350 || !/^https:\/\//.test(value) || !URL.canParse(value)) return false;
  const url = new URL(value);
  if ((!crossOrigin && url.origin !== new URL(page).origin) || url.username || url.password || url.hash ||
      !publicPage(url.origin + url.pathname) || !/^\/[a-zA-Z0-9._~/-]*$/.test(url.pathname)) return false;
  const segments = (url.hostname + url.pathname).split(/[._~/-]+/);
  if (unsafeRoute.test(segments.join("")) || segments.some(s => unsafeSegment.test(s) ||
      s.length > 48 || /^[a-f0-9]{16,}$/i.test(s))) return false;
  const seen = new Set<string>();
  for (const [key, val] of url.searchParams) {
    if (seen.has(key) || seen.size >= 12) return false;
    seen.add(key);
    if (/^(page|offset|limit|year|month|day|per_page|size|skip|count|v)$/.test(key) && /^\d{1,4}$/.test(val)) continue;
    if (/^(lang|locale)$/.test(key) && /^[a-z]{2}(?:-[A-Z]{2})?$/.test(val)) continue;
    if (/^(date|start_date|end_date)$/.test(key) && /^\d{4}-\d{2}-\d{2}$/.test(val)) continue;
    if (/^(lat|lon|latitude|longitude)$/.test(key) && /^-?\d{1,3}(?:\.\d{1,5})?$/.test(val)) continue;
    if (/^(format|units|currency|country|base|quotes|symbols|fields|daily|hourly|current|timezone)$/.test(key) &&
        /^[a-zA-Z_]{1,28}(?:,[a-zA-Z_]{1,28}){0,7}$/.test(val) && !unsafeRoute.test(val)) continue;
    return false;
  }
  return true;
}
