// @vitest-environment node
import { expect, it } from "vitest";
import { inspectSandbox } from "../sandbox-reader";

it.runIf(process.env.ORDILO_SANDBOX_TEST === "1")("renders the public price page in an isolated VM", async () => {
  const page = await inspectSandbox("https://www.miniatur-wunderland.de/besuchen/planen/preise/", AbortSignal.timeout(32000));
  expect(page.text.includes("Schulgruppen")).toBe(true);
}, 40000);

it.runIf(process.env.ORDILO_BROWSER_LOCAL === "1")("renders cached scripts and extracts dynamic links offline", async () => {
  const { spawnSync } = await import("node:child_process");
  const { downloadPage, offlineReader } = await import("../sandbox-reader");
  const download = downloadPage
    .replace('import { writeFile } from "node:fs/promises";', `
      const files = new Map();
      const writeFile = async (path, data) => files.set(path, data.toString());
      const readFile = async path => files.get(path);
    `)
    .replace('import { lookup } from "node:dns/promises";', 'const lookup = async () => [{address:"93.184.216.34"}];')
    .replace('import { get } from "node:https";', `
      const requests = [];
      function get(url, options, ready) {
        requests.push(url.href);
        const html = '<main></main><form action="/booking" method="post"></form>' +
          '<script src="/login.js"></script><script src="https://other.invalid/app.js"></script>' +
          '<script src="/app.js"></script><script>document.forms[0].submit();fetch("/book",{method:"POST"}).catch(()=>{})</script>';
        const js = 'document.querySelector("main").innerHTML = ' + JSON.stringify('<a href="/info">Dynamischer Preis</a>');
        const data = [Buffer.from(url.pathname === "/" ? html : js)];
        ready(Object.assign(data, { complete: true, statusCode: 200,
          headers: { "content-type": url.pathname === "/" ? "text/html" : "text/javascript" } }));
        return { on() {} };
      }
    `);
  const script = download + `
    import { chromium } from "playwright-core";
    const browser = await chromium.launch({channel: "chrome"});
    try {
      ${offlineReader}
      console.log(JSON.stringify({ requests, page: JSON.parse(files.get("result.json")) }));
    } finally { await browser.close(); }
  `;
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", script, "https://example.org/"],
    { encoding: "utf8", timeout: 13000 });
  expect(run.status, run.stderr.slice(0, 500)).toBe(0);
  expect(JSON.parse(run.stdout)).toEqual({
    requests: ["https://example.org/", "https://example.org/app.js"],
    page: { text: "Dynamischer Preis", links: [{ href: "https://example.org/info", label: "Dynamischer Preis" }] },
  });
}, 15000);
