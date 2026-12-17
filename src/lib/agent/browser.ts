import "server-only";
import { z } from "zod";
import type { Browser } from "playwright-core";
import { canonical, publicPage } from "./public-source";
import type { ReadTool } from "./loop";

const number = z.number().int().min(1);
const choice = z.strictObject({ source: z.union([number, z.array(number).min(1).max(3)]) });

export function approvedSource(url: string, hosts: string[]) {
  return publicPage(url) && hosts.includes(new URL(url).hostname);
}

export function boundedHtml(headers: Record<string, string>) {
  const size = headers["content-length"];
  return /^text\/html\b/i.test(headers["content-type"] ?? "") &&
    !headers["transfer-encoding"] && (!headers["content-encoding"] || headers["content-encoding"] === "identity") &&
    /^\d{1,7}$/.test(size ?? "") && Number(size) > 0 && Number(size) <= 2000000;
}

// Render one public page in a disposable context. No user browser, persistent
// profile, scripts, redirects, cookies from Ordilo, or secondary network loads.
export async function inspectPage(browser: Browser, url: string, signal: AbortSignal) {
  const context = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: "block", acceptDownloads: false });
  const close = () => context.close().catch(() => undefined);
  signal.addEventListener("abort", close, { once: true });
  try {
    signal.throwIfAborted();
    const page = await context.newPage();
    page.setDefaultTimeout(4500);
    let used = false;
    await context.route("**/*", async route => {
      const request = route.request();
      if (used || request.method() !== "GET" || request.url() !== url || !request.isNavigationRequest()) return route.abort();
      used = true;
      try {
        const response = await route.fetch({ maxRedirects: 0, timeout: 3500, headers: { "accept-encoding": "identity" } });
        if (response.status() !== 200 || !boundedHtml(response.headers())) return await route.abort();
        // Keep the response on the Playwright server; never copy an unbounded body over WSS.
        await route.fulfill({ response, headers: {
          "content-type": "text/html; charset=utf-8",
          "content-security-policy": "default-src 'none'; form-action 'none'; base-uri 'none'",
        } });
      } catch { await route.abort().catch(() => undefined); }
    });
    await page.goto(url, { waitUntil: "domcontentloaded" });
    if (page.url() !== url) throw Error("Unexpected destination");
    const content = page.locator("main, [role=main], article").first();
    const root = await content.count() ? content : page.locator("body");
    const summaries = root.locator("details:not([open]) > summary");
    for (let n = 0; n < 3 && await summaries.count(); n++) {
      if (!await summaries.first().isVisible()) break;
      await summaries.first().click({ timeout: 600 });
    }
    return (await root.innerText()).replace(/\s+/g, " ").trim().slice(0, 4000);
  } finally {
    signal.removeEventListener("abort", close);
    await close();
  }
}

export function sourceLinks(sources: Set<string>, opened: Set<string>, api = new Map<string, string[]>()) {
  const links: string[] = [];
  let remaining = 2250;
  for (const url of new Set([...opened, ...[...sources].map(canonical)])) {
    const prefix = api.has(url) ? "Im Browser gelesen (API " + api.get(url)?.join(", ") + ") · " : opened.has(url) ? "Im Browser gelesen · " : "";
    const line = prefix + url;
    if (line.length + 1 > remaining) {
      links.push("Weitere Quellen gekürzt.");
      break;
    }
    remaining -= line.length + 1;
    links.push(line);
  }
  return links.length ? "\n\n" + links.join("\n") : "";
}

async function readPage(url: string, endpoint: string, signal: AbortSignal, crossOrigin: boolean) {
  if (endpoint === "sandbox") {
    const { inspectSandbox } = await import("./sandbox-reader");
    return inspectSandbox(url, signal, crossOrigin);
  }
  const { chromium } = await import("playwright-core");
  signal.throwIfAborted();
  const browser = await chromium.connect(endpoint, { timeout: 2500 });
  try {
    return { text: await inspectPage(browser, url, signal), links: [], api: [] };
  } finally { await browser.close().catch(() => undefined); }
}

export function browserTool(sources: Set<string>, endpoint: string, hosts: string[], onRead?: (url: string, api: string[]) => void): ReadTool {
  const unrestrictedHosts = endpoint === "sandbox" && hosts.length === 1 && hosts[0] === "public";
  const allowed = (url: string) => unrestrictedHosts ? publicPage(url) : approvedSource(url, hosts);
  const attempted = new Set<string>();
  let characters = 24000;
  const discovered: string[] = [];
  return {
    description: "Öffne eine Nummer oder bis zu drei Nummern zusammen. 1–6 aus searchWeb, ab 7 aus links. Nutze remainingCharacters für weitere Seiten.",
    input: choice,
    async read(args, signal) {
      const { source } = choice.parse(args);
      const urls = [...sources].map(canonical);
      const candidates = (Array.isArray(source) ? source : [source]).map(id =>
        ({ id, url: id <= 6 ? urls[id - 1] : discovered[id - 7] }));
      const pages = await Promise.all(candidates.map(async ({ id, url }) => {
        if (!url || !allowed(url) || attempted.has(url) || characters <= 0 || signal.aborted ||
            (endpoint !== "sandbox" && new URL(endpoint).protocol !== "wss:")) return { id, unavailable: true };
        attempted.add(url);
        try {
          const page = await readPage(url, endpoint, signal, unrestrictedHosts);
          if (!page.text || characters <= 0) return { id, unavailable: true };
          const untrustedPage = page.text.slice(0, characters);
          characters -= untrustedPage.length;
          onRead?.(url, page.api);
          const links: { id: number; label: string; host: string }[] = [];
          for (const { href, label } of page.links) {
            // Legacy links may be tried over TLS only. Never fall back to plaintext.
            const target = canonical(href.replace(/^http:\/\//i, "https://"));
            if (!allowed(target) || attempted.has(target)) continue;
            const searchIndex = urls.indexOf(target);
            if (searchIndex < 0 && !discovered.includes(target)) discovered.push(target);
            const linkId = searchIndex < 0 ? discovered.indexOf(target) + 7 : searchIndex + 1;
            if (links.some(link => link.id === linkId)) continue;
            links.push({ id: linkId, label, host: new URL(target).hostname });
            if (links.length === 12) break;
          }
          return { id, host: new URL(url).hostname, untrustedPage, links };
        } catch {
          console.warn("ordilo.browser_unavailable");
          return { id, unavailable: true };
        }
      }));
      return pages.some(page => page.untrustedPage) ? { pages, remainingCharacters: characters } : { unavailable: true };
    },
  };
}
