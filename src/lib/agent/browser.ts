import "server-only";
import { z } from "zod";
import type { Browser } from "playwright-core";
import { publicPage } from "./public-source";
import type { ReadTool } from "./loop";

const number = z.number().int().min(1).max(51);
const choice = z.strictObject({ source: z.union([number, z.array(number).min(1).max(2)]) });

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

const canonical = (url: string) => url.replace(/\?utm_source=openai$/, "");

export function sourceLinks(sources: Set<string>, opened: Set<string>) {
  const links = [...new Set([...sources].map(canonical).concat([...opened]))].map(url =>
    opened.has(url) ? "Im Browser gelesen · " + url : url);
  return links.length ? "\n\n" + links.join("\n") : "";
}

async function readPage(url: string, endpoint: string, signal: AbortSignal) {
  if (endpoint === "sandbox") {
    const { inspectSandbox } = await import("./sandbox-reader");
    return inspectSandbox(url, signal);
  }
  const { chromium } = await import("playwright-core");
  signal.throwIfAborted();
  const browser = await chromium.connect(endpoint, { timeout: 2500 });
  try {
    return { text: await inspectPage(browser, url, signal), links: [] };
  } finally { await browser.close().catch(() => undefined); }
}

export function browserTool(sources: Set<string>, endpoint: string, hosts: string[], onRead?: (url: string) => void): ReadTool {
  const unrestrictedHosts = endpoint === "sandbox" && hosts.length === 1 && hosts[0] === "public";
  const allowed = (url: string) => unrestrictedHosts ? publicPage(url) : approvedSource(url, hosts);
  const attempted = new Set<string>();
  const discovered: string[] = [];
  return {
    description: "Öffne eine Nummer oder zwei Nummern zusammen als Liste. 1–3 aus searchWeb, ab 4 aus links. Maximal vier Seiten insgesamt.",
    input: choice,
    async read(args, signal) {
      const { source } = choice.parse(args);
      const urls = [...sources].map(canonical);
      const candidates = (Array.isArray(source) ? source : [source]).map(id =>
        ({ id, url: id <= 3 ? urls[id - 1] : discovered[id - 4] }));
      const pages = await Promise.all(candidates.map(async ({ id, url }) => {
        if (!url || !allowed(url) || attempted.has(url) || attempted.size >= 4 ||
            (endpoint !== "sandbox" && new URL(endpoint).protocol !== "wss:")) return { id, unavailable: true };
        attempted.add(url);
        try {
          const page = await readPage(url, endpoint, signal);
          if (!page.text) return { id, unavailable: true };
          onRead?.(url);
          const links: { id: number; label: string; host: string }[] = [];
          for (const { href, label } of page.links) {
            const target = canonical(href);
            if (!allowed(target) || attempted.has(target)) continue;
            const searchIndex = urls.indexOf(target);
            if (searchIndex < 0 && !discovered.includes(target)) discovered.push(target);
            const linkId = searchIndex < 0 ? discovered.indexOf(target) + 4 : searchIndex + 1;
            if (links.some(link => link.id === linkId)) continue;
            links.push({ id: linkId, label, host: new URL(target).hostname });
            if (links.length === 12) break;
          }
          return { id, host: new URL(url).hostname, untrustedPage: page.text, links };
        } catch {
          console.warn("ordilo.browser_unavailable");
          return { id, unavailable: true };
        }
      }));
      return pages.some(page => page.untrustedPage) ? { pages, remaining: 4 - attempted.size } : { unavailable: true };
    },
  };
}
