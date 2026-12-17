import "server-only";
import { z } from "zod";
import type { Browser } from "playwright-core";
import { isSafePublicSourceUrl } from "@ordilo/chat-contract";
import type { ReadTool } from "./loop";

const choice = z.strictObject({ source: z.number().int().min(1).max(3) });

export function approvedSource(url: string, hosts: string[]) {
  if (!isSafePublicSourceUrl(url)) return false;
  const parsed = new URL(url);
  return hosts.includes(parsed.hostname) && !parsed.port && !parsed.search &&
    !parsed.hash && /^\/[\p{L}\d._/-]*$/u.test(parsed.pathname) &&
    !/\b(login|logout|auth|oauth|account|admin|delete|unsubscribe)\b/i.test(parsed.pathname);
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

export function sourceLinks(sources: Set<string>, opened: string) {
  const links = [...new Set([...sources].map(canonical))].map(url =>
    url === opened ? "Im Browser gelesen · " + url : url);
  return links.length ? "\n\n" + links.join("\n") : "";
}

export function browserTool(sources: Set<string>, endpoint: string, hosts: string[], onRead?: (url: string) => void): ReadTool {
  let opened = false;
  return {
    description: "Öffne eine öffentliche Quelle aus searchWeb per Nummer (ab 1) für mehr Details. Nur einmal.",
    input: choice,
    async read(args, signal) {
      const raw = [...sources][choice.parse(args).source - 1];
      const url = raw && canonical(raw);
      if (opened || !url || !approvedSource(url, hosts) || (endpoint !== "sandbox" && new URL(endpoint).protocol !== "wss:")) return { unavailable: true };
      opened = true;
      if (endpoint === "sandbox") {
        try {
          const { inspectSandbox } = await import("./sandbox-reader");
          const untrustedPage = await inspectSandbox(url, signal);
          onRead?.(url);
          return { untrustedPage };
        } catch {
          console.warn("ordilo.browser_unavailable");
          return { unavailable: true };
        }
      }
      const { chromium } = await import("playwright-core");
      signal.throwIfAborted();
      const browser = await chromium.connect(endpoint, { timeout: 2500 });
      try {
        const untrustedPage = await inspectPage(browser, url, signal);
        if (untrustedPage) onRead?.(url);
        return { untrustedPage };
      }
      finally { await browser.close().catch(() => undefined); }
    },
  };
}
