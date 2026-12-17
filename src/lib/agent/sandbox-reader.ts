import "server-only";
import { Sandbox } from "@vercel/sandbox";
import { z } from "zod";
import { publicDataUrl, publicLibrary, publicPage, restricted, transaction } from "./public-source";
import lock from "./browser-runtime-lock.json";

const denied = [
  "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16",
  "172.16.0.0/12", "192.0.0.0/24", "192.0.2.0/24", "192.88.99.0/24", "192.168.0.0/16",
  "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/4", "240.0.0.0/4",
];

// Executed inside an empty VM. No application files, credentials or chat history.
const downloader = String.raw`
import { writeFile } from "node:fs/promises";
import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { BlockList, isIPv4 } from "node:net";
const blocked = new BlockList();
for (const range of ${JSON.stringify(denied)}) {
  const [base, bits] = range.split("/");
  blocked.addSubnet(base, Number(bits));
}
const url = new URL(process.argv[1]);
const signal = AbortSignal.timeout(6000);
const records = await lookup(url.hostname + ".", { family: 4, all: true });
if (!records.length || records.some(({address}) => !isIPv4(address) || blocked.check(address))) process.exit(1);
// Pin the checked address without changing SNI, Host or certificate verification.
async function download(url, types, limit, origin) {
  const mime = types.join(", ");
  const response = await new Promise((resolve, reject) => {
    get(url, {
      agent: false, family: 4, signal,
      lookup: (_, options, done) => done(null, records[0].address, 4),
      headers: { accept: mime, "accept-encoding": "identity", ...(origin ? { origin } : {}) }
    }, resolve).on("error", reject);
  });
  const headers = response.headers;
  if (origin && !["*", origin].includes(headers["access-control-allow-origin"])) {
    response.destroy();
    throw Error("Origin not allowed");
  }
  if (response.statusCode !== 200 || !types.includes(headers["content-type"]?.split(";")[0].trim().toLowerCase()) ||
      (headers["content-encoding"] || "identity") !== "identity" ||
      Number(headers["content-length"]) > limit) {
    response.destroy();
    throw Error("Invalid transfer");
  }
  const bytes = [];
  let size = 0;
  for await (const part of response) {
    size += part.length;
    if (size > limit) throw Error("Invalid transfer");
    bytes.push(part);
  }
  if (!size || !response.complete) throw Error("Invalid transfer");
  return Buffer.concat(bytes);
}
`;

export const downloadData = downloader + String.raw`
const library = process.argv[4] === "library";
const origin = process.argv[3] === url.origin ? undefined : process.argv[3];
const entries = await Promise.all(JSON.parse(process.argv[2]).map(async href => {
  try {
    const target = new URL(href);
    if (target.origin !== url.origin || target.username || target.password) return null;
    if (library) {
      const body = await download(target, ["application/javascript", "text/javascript"], 750000, origin);
      return [href, body.toString("utf8")];
    }
    const body = await download(target, ["application/json"], 200000, origin);
    const json = body.toString("utf8");
    JSON.parse(json);
    return [href, json];
  } catch { return null; }
}));
await writeFile("data.json", JSON.stringify(entries.filter(Boolean)));
`;

export const downloadPage = downloader + String.raw`
const html = await download(url, ["text/html"], 2000000);
await writeFile("source.html", html);
// Parse inert markup. Foreign assets need separate validation and a separately pinned origin.
const { parse } = await import("parse5");
const queue = [parse(html.toString("utf8"))];
let base = url;
let baseSeen = false;
const scripts = new Set();
const external = new Set();
while (queue.length && (scripts.size < 12 || external.size < 128)) {
  const node = queue.pop();
  if (node.childNodes) for (let i = node.childNodes.length - 1; i >= 0; i--) queue.push(node.childNodes[i]);
  if (node.tagName === "base" && !baseSeen) {
    const href = node.attrs.find(a => a.name === "href")?.value;
    if (href !== undefined) {
      baseSeen = true;
      if (URL.canParse(href, url)) {
        const candidate = new URL(href, url);
        if (candidate.origin === url.origin && !candidate.username && !candidate.password) base = candidate;
      }
    }
  }
  if (node.tagName !== "script") continue;
  const src = node.attrs.find(a => a.name === "src")?.value;
  if (!src || src.length > 350 || !URL.canParse(src, base)) continue;
  const asset = new URL(src, base);
  if (asset.origin !== url.origin) {
    if (asset.href.length <= 350 && external.size < 128) external.add(asset.href);
    continue;
  }
  if (scripts.size >= 12 || asset.username || asset.password || (asset.search && !/^\?v=\d{1,12}$/.test(asset.search)) || asset.hash ||
      !/^\/[a-zA-Z0-9._~/-]+\.m?js$/.test(asset.pathname)) continue;
  const words = asset.pathname.toLowerCase().split(/[._~/-]+/);
  if (words.some(w => ${restricted}.test(w)) || ${transaction}.test(words.join(""))) continue;
  scripts.add(asset.href);
}
await writeFile("external.json", JSON.stringify([...external]));
const cache = await Promise.all([...scripts].map(async href => {
  try {
    const body = await download(new URL(href), ["application/javascript", "text/javascript"], 750000);
    return [href, body.toString("utf8")];
  } catch { return null; }
}));
await writeFile("scripts.json", JSON.stringify(cache.filter(Boolean)));
`;

export const offlineReader = String.raw`
const url = new URL(process.argv[1]).href;
const html = await readFile("source.html", "utf8");
const cache = new Map(JSON.parse(await readFile("scripts.json", "utf8")));
const libraries = JSON.parse(await readFile("libraries.json", "utf8"));
const origins = new Set();
for (const [href, body] of libraries) {
  cache.set(href, body);
  origins.add(new URL(href).origin);
}
const data = new Map(JSON.parse(await readFile("data.json", "utf8")));
const pending = new Set();
const context = await browser.newContext({ serviceWorkers: "block", acceptDownloads: false });
const page = await context.newPage();
page.setDefaultTimeout(4000);
const csp = "default-src 'none'; connect-src https:; script-src 'self' 'unsafe-inline' " + [...origins].join(" ") + "; style-src 'unsafe-inline'; form-action 'none'; base-uri 'self'; sandbox allow-scripts allow-same-origin";
let initial = true;
await context.route("**/*", async route => {
  const req = route.request();
  if (req.method() !== "GET") return route.abort();
  if (initial && req.url() === url && req.isNavigationRequest() && req.frame() === page.mainFrame()) {
    initial = false;
    return route.fulfill({ contentType: "text/html; charset=utf-8", headers: { "content-security-policy": csp }, body: html });
  }
  if (req.resourceType() === "script" && cache.has(req.url())) {
    return route.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: cache.get(req.url()) });
  }
  if (["fetch", "xhr"].includes(req.resourceType()) && req.url().startsWith("https://") &&
      req.url().length <= 350 && !req.postData() &&
      !Object.keys(await req.allHeaders()).some(key => /authorization|cookie|token|key|csrf/i.test(key))) {
    if (data.has(req.url())) {
      await route.fulfill({ contentType: "application/json", body: data.get(req.url()),
        headers: { "access-control-allow-origin": "*" } });
      return;
    }
    if (pending.size < 12) pending.add(req.url());
  }
  return route.abort();
});
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForLoadState("networkidle", { timeout: 1200 }).catch(() => {});
if (page.url() !== url) throw Error("Unexpected destination");
const main = page.locator("main, [role=main], article").first();
const root = await main.count() ? main : page.locator("body");
await root.locator("details").evaluateAll(nodes => {
  for (const node of nodes.slice(0, 3)) node.setAttribute("open", "");
});
const links = await page.locator("a[href]").evaluateAll(nodes => nodes.slice(0, 300)
  .sort((a, b) => Number(!!b.closest("main,article,[role=main]")) - Number(!!a.closest("main,article,[role=main]")))
  .slice(0, 80).map(a => ({
  href: a.href, label: (a.innerText || a.getAttribute("aria-label") || "").trim().slice(0, 80)
})).filter(a => typeof a.href === "string" && a.href.length <= 350 && a.label));
const text = (await root.innerText()).replace(/\s+/g," ").trim().slice(0,4000);
await writeFile("result.json", JSON.stringify({ text, links, requests: [...pending] }));
`;

export const renderPage = `
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { brotliDecompressSync } from "node:zlib";
import { chromium } from "playwright-core";
import binary from "@sparticuz/chromium";
// Minimal Linux images lack NSS. Use the libraries from the same integrity-pinned package.
const libs = "/tmp/browser-libs";
await mkdir(libs, { recursive: true });
const archive = await readFile("node_modules/@sparticuz/chromium/bin/al2023.tar.br");
execFileSync("tar", ["-xf", "-", "-C", libs], { input: brotliDecompressSync(archive) });
const browser = await chromium.launch({ executablePath: await binary.executablePath(), args: binary.args,
  env: { FONTCONFIG_PATH: "/tmp/fonts", LD_LIBRARY_PATH: libs + "/lib", HOME: "/tmp", PATH: "/usr/bin:/bin" }, timeout: 6000 });
try {
  ${offlineReader}
} finally { await browser.close(); }
`;

const policy = (host: string) => ({
  allow: [host],
  subnets: { deny: denied },
});

const resultSchema = z.strictObject({
  text: z.string().trim().max(4000),
  requests: z.array(z.string().max(350)).max(12).default([]),
  links: z.array(z.strictObject({ href: z.string().max(350), label: z.string().max(80) })).max(80),
});


// Never restore networking to a VM that has run untrusted JavaScript.
async function readOrigin(pageOrigin: string, origin: string, targets: string[], signal: AbortSignal, kind: "library" | "json") {
  const reader = await Sandbox.create({ architecture: "amd64", persistent: false, timeout: 10000,
    networkPolicy: policy(new URL(origin).hostname), signal });
  try {
    const result = await reader.runCommand("node", ["--input-type=module", "-e", downloadData, origin, JSON.stringify(targets), pageOrigin, kind], { signal });
    if (result.exitCode) return;
    const cache = await reader.readFileToBuffer({ path: "data.json" }, { signal });
    if (!cache || cache.length > (kind === "library" ? 6000000 : 1200000)) return;
    return z.array(z.tuple([z.string(), z.string().max(kind === "library" ? 750000 : 200000)])).max(targets.length)
      .parse(JSON.parse(cache.toString("utf8"))).filter(([href]) => targets.includes(href));
  } finally { await reader.stop().catch(() => undefined); }
}

async function resourceCache(url: string, targets: string[], signal: AbortSignal, kind: "library" | "json") {
  const groups = new Map<string, string[]>();
  for (const target of targets) {
    const origin = new URL(target).origin;
    if (!groups.has(origin) && groups.size >= 3) continue;
    groups.set(origin, [...(groups.get(origin) ?? []), target]);
  }
  const entries = await Promise.all([...groups].map(async ([origin, hrefs]) =>
    await readOrigin(new URL(url).origin, origin, hrefs, signal, kind).catch(() => undefined) ?? []));
  return new Map(entries.flat());
}

export async function inspectSandbox(url: string, parent: AbortSignal, crossOrigin = false) {
  if (!publicPage(url)) throw Error("Invalid source");
  const signal = AbortSignal.any([parent, AbortSignal.timeout(33000)]);
  const vm = await Sandbox.create({ architecture: "amd64", persistent: false, timeout: 38000,
    networkPolicy: policy("registry.npmjs.org"), signal }).catch((error: unknown) => {
    const status = (error as { response?: { status?: number } })?.response?.status;
    console.warn("ordilo.browser_failed", { stage: "create", status: Number.isInteger(status) ? status : undefined });
    throw Error("Browser initialization failed");
  });
  let stage = "install";
  try {
    await vm.writeFiles([
      { path: "package.json", content: Buffer.from(JSON.stringify(lock.packages[""])) },
      { path: "package-lock.json", content: Buffer.from(JSON.stringify(lock)) },
    ], { signal });
    const install = await vm.runCommand("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund", "--fetch-retries=0"], { signal });
    if (install.exitCode) throw Error("Install failed");
    stage = "download";
    await vm.update({ networkPolicy: policy(new URL(url).hostname) });
    const run = (script: string, args: string[] = []) =>
      vm.runCommand("node", ["--input-type=module", "-e", script, ...args], { signal });
    if ((await run(downloadPage, [url])).exitCode) throw Error("Source unavailable");
    stage = "isolate";
    await vm.update({ networkPolicy: "deny-all" });
    stage = "libraries";
    let libraries = Buffer.from("[]");
    if (crossOrigin) {
      const manifest = await vm.readFileToBuffer({ path: "external.json" }, { signal });
      if (!manifest || manifest.length > 100000) throw Error("Invalid manifest");
      const declared = z.array(z.string().max(350)).max(128).parse(JSON.parse(manifest.toString()));
      const targets = declared.filter(publicLibrary).slice(0, 6);
      const scripts = await resourceCache(url, targets, signal, "library");
      libraries = Buffer.from(JSON.stringify([...scripts]));
    }
    await vm.writeFiles([{ path: "libraries.json", content: libraries }], { signal });
    const render = async (content: Buffer) => {
      stage = "render";
      await vm.writeFiles([{ path: "data.json", content }], { signal });
      if ((await run(renderPage, [url])).exitCode) throw Error("Browser failed");
      stage = "result";
      const bytes = await vm.readFileToBuffer({ path: "result.json" }, { signal });
      if (!bytes || bytes.length > 250000) throw Error("Invalid page");
      return resultSchema.parse(JSON.parse(bytes.toString("utf8")));
    };
    const initial = await render(Buffer.from("[]"));
    stage = "data";
    const targets = [...new Set(initial.requests)].filter(href => publicDataUrl(url, href, crossOrigin)).slice(0, 3);
    const cache = await resourceCache(url, targets, signal, "json");
    const page = cache.size ? await render(Buffer.from(JSON.stringify([...cache]))) : initial;
    if (!page.text) throw Error("No readable page");
    return { text: page.text, links: page.links };
  } catch {
    console.warn("ordilo.browser_failed", { stage });
    throw Error("Page unavailable");
  } finally {
    await vm.stop().catch(() => undefined);
  }
}
