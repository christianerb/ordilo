// @vitest-environment node
import { expect, it } from "vitest";
import { boundedHtml, approvedSource, browserTool } from "../browser";

const hosts = ["www.hamburg.de"];
it("only accepts exact public hosts and plain paths", () => {
  expect(approvedSource("https://www.hamburg.de/ferien", hosts)).toBe(true);
  for (const url of ["https://www.hamburg.de.evil.test/", "http://www.hamburg.de/", "https://127.0.0.1/",
    "https://www.hamburg.de:8443/", "https://www.hamburg.de/logout", "https://www.hamburg.de/?secret=42"]) {
    expect(approvedSource(url, hosts)).toBe(false);
  }
});
it("never opens a model-supplied URL or an unknown source", async () => {
  const tool = browserTool(new Set(), "wss://example.org", hosts);
  const signal = new AbortController().signal;
  await expect(tool.read({ source: 1 }, signal)).resolves.toEqual({ unavailable: true });
  await expect(tool.read({ source: 1, url: "https://www.hamburg.de/" }, signal)).rejects.toThrow();
});

it.skipIf(process.env.ORDILO_BROWSER_LOCAL !== "1")("renders details without scripts, subrequests or redirects", async () => {
  const { createServer } = await import("node:http");
  const { chromium } = await import("playwright-core");
  const { inspectPage } = await import("../browser");
  const requests: string[] = [];
  const server = createServer((request, response) => {
    requests.push(request.url ?? "");
    if (request.url === "/redirect") return response.writeHead(302, { location: "/next" }).end();
    response.setHeader("content-type", "text/html");
    response.end('<main><details><summary>Eintritt</summary>Sieben Euro</details><script>fetch("/script")</script><img src="/picture"></main>');
  });
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw Error();
    const url = "http://127.0.0.1:" + address.port;
    const signal = AbortSignal.timeout(8000);
    expect(await inspectPage(browser, url + "/", signal)).toContain("Sieben Euro");
    await expect(inspectPage(browser, url + "/redirect", signal)).rejects.toThrow();
    expect(requests).toEqual(["/", "/redirect"]);
  } finally {
    server.close();
    await browser.close();
  }
}, 15000);

it("rejects unknown, compressed and oversized transfers before reading the body", () => {
  const html = { "content-type": "text/html", "content-length": "2000000" };
  expect(boundedHtml(html)).toBe(true);
  expect(boundedHtml({ ...html, "content-length": "2000001" })).toBe(false);
  expect(boundedHtml({ ...html, "content-encoding": "gzip" })).toBe(false);
  expect(boundedHtml({ ...html, "transfer-encoding": "chunked" })).toBe(false);
  expect(boundedHtml({ "content-type": "text/html" })).toBe(false);
});
