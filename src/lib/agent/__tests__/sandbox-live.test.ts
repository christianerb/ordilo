// @vitest-environment node
import { expect, it } from "vitest";
import { inspectSandbox } from "../sandbox-reader";

it.runIf(process.env.ORDILO_SANDBOX_TEST === "1")("renders the public price page in an isolated VM", async () => {
  const page = await inspectSandbox("https://www.miniatur-wunderland.de/besuchen/planen/preise/", AbortSignal.timeout(32000));
  expect(page.text.includes("Schulgruppen")).toBe(true);
}, 40000);

it.runIf(process.env.ORDILO_BROWSER_LOCAL === "1").each(["https://example.org", "https://example.org/öffnen"])("renders relative scripts and links offline for %s", async url => {
  const { spawnSync } = await import("node:child_process");
  const { downloadPage, offlineReader } = await import("../sandbox-reader");
  const download = downloadPage
    .replace('import { writeFile } from "node:fs/promises";', `
      const files = new Map([["data.json", "[]"]]);
      const writeFile = async (path, data) => files.set(path, data.toString());
      const readFile = async path => files.get(path);
    `)
    .replace('import { lookup } from "node:dns/promises";', 'const lookup = async () => [{address:"93.184.216.34"}];')
    .replace('import { get } from "node:https";', `
      const requests = [];
      function get(url, options, ready) {
        requests.push(url.href);
        const extras = Array.from({length: 11}, (_, i) => '<script src="/lib' + i + '.js"></script>').join("");
        const html = extras + '<base href="/angebote/"><main></main><form action="/booking" method="post"></form>' +
          '<script src="/login.js"></script><script integrity="sha384-mbqwFesJGfuC4s7/qS+czTmkqce57BWClP0MPyZbgFLc5/tnozvPlQZaSSIywRoB" crossorigin="anonymous" src="https://cdn.example.org/lib.js"></script>' +
          '<script src="app.js?v=123"></script><script>document.forms[0].submit();fetch("/book",{method:"POST"}).catch(()=>{})</script>';
        const js = 'document.querySelector("main").innerHTML = window.renderTitle(' + JSON.stringify('<a href="info">Dynamischer Preis</a>') + ")";
        const load = 'fetch("https://data.example.com/v3/exhibits?page=1").then(r=>r.json()).then(d=>document.querySelector("main").append(d.price)).catch(()=>{});' +
          'fetch("/api/items",{headers:{Authorization:"test"}}).catch(()=>{});';
        const data = [Buffer.from(requests.length === 1 ? html : url.pathname.startsWith("/lib") ? "void 0" : js + ";" + load)];
        ready(Object.assign(data, { complete: true, statusCode: 200,
          headers: { "content-type": requests.length === 1 ? "text/html" : "text/javascript" } }));
        return { on() {} };
      }
    `);
  const script = download + `
    import { chromium } from "playwright-core";
    const [library] = JSON.parse(files.get("external.json"));
    if (library !== "https://cdn.example.org/lib.js") throw Error("No external library");
    files.set("libraries.json", JSON.stringify([[library, "window.renderTitle = title => title"]]));
    const browser = await chromium.launch({channel: "chrome"});
    try {
      { ${offlineReader} }
      const initial = JSON.parse(files.get("result.json"));
      if (initial.requests.length !== 1 || initial.requests[0] !== "https://data.example.com/v3/exhibits?page=1") throw Error("Unexpected request");
      files.set("data.json", JSON.stringify([[initial.requests[0], JSON.stringify({price: " 42 EUR"})]]));
      { ${offlineReader} }
      console.log(JSON.stringify({ requests, page: JSON.parse(files.get("result.json")) }));
    } finally { await browser.close(); }
  `;
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", script, url],
    { encoding: "utf8", timeout: 13000 });
  expect(run.status, run.stderr.slice(0, 500)).toBe(0);
  expect(JSON.parse(run.stdout)).toEqual({
    requests: [new URL(url).href, ...Array.from({ length: 11 }, (_, i) => "https://example.org/lib" + i + ".js"), "https://example.org/angebote/app.js?v=123"],
    page: { requests: [], text: "Dynamischer Preis 42 EUR", links: [{ href: "https://example.org/angebote/info", label: "Dynamischer Preis" }] },
  });
}, 15000);
