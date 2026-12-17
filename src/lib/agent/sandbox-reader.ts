import "server-only";
import { publicPage } from "./public-source";
import lock from "./browser-runtime-lock.json";

const denied = [
  "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16",
  "172.16.0.0/12", "192.0.0.0/24", "192.0.2.0/24", "192.88.99.0/24", "192.168.0.0/16",
  "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/4", "240.0.0.0/4",
];

// Executed inside an empty VM. No application files, credentials or chat history.
export const downloadPage = String.raw`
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
const response = await new Promise((resolve, reject) => {
  get(url, {
    agent: false, family: 4, signal,
    lookup: (_, options, done) => done(null, records[0].address, 4),
    headers: { accept: "text/html", "accept-encoding": "identity" }
  }, resolve).on("error", reject);
});
const headers = response.headers;
if (response.statusCode !== 200 || !/^text\/html(?:;|$)/i.test(headers["content-type"] || "") ||
    (headers["content-encoding"] || "identity") !== "identity" ||
    Number(headers["content-length"]) > 2000000) process.exit(1);
const bytes = [];
let size = 0;
for await (const part of response) {
  size += part.length;
  if (size > 2000000) process.exit(1);
  bytes.push(part);
}
if (!size || !response.complete) process.exit(1);
await writeFile("source.html", Buffer.concat(bytes));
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
  const page = await browser.newPage({ javaScriptEnabled: false, serviceWorkers: "block", acceptDownloads: false });
  page.setDefaultTimeout(4000);
  await page.route("**/*", route => route.abort());
  const html = await readFile("source.html", "utf8");
  await page.setContent(html, { waitUntil: "domcontentloaded" });
  const main = page.locator("main, [role=main], article").first();
  const root = await main.count() ? main : page.locator("body");
  await root.locator("details").evaluateAll(nodes => {
    for (const node of nodes.slice(0, 3)) node.setAttribute("open", "");
  });
  const result = (await root.innerText()).replace(/\\s+/g," ").trim().slice(0,4000);
  if (!result) throw Error("No readable page");
  await writeFile("/tmp/result.txt", result);
} finally { await browser.close(); }
`;

const policy = (host: string) => ({
  allow: [host],
  subnets: { deny: denied },
});

export async function inspectSandbox(url: string, parent: AbortSignal) {
  if (!publicPage(url)) throw Error("Invalid source");
  const { Sandbox } = await import("@vercel/sandbox");
  const signal = AbortSignal.any([parent, AbortSignal.timeout(25000)]);
  const vm = await Sandbox.create({ architecture: "amd64", persistent: false, timeout: 30000,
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
    stage = "render";
    const rendered = await run(renderPage);
    if (rendered.exitCode) throw Error("Browser failed");
    stage = "result";
    const bytes = await vm.readFileToBuffer({ path: "/tmp/result.txt" }, { signal });
    const text = bytes?.toString("utf8").trim();
    if (!text || text.length > 4000) throw Error("Invalid page");
    return text;
  } catch {
    console.warn("ordilo.browser_failed", { stage });
    throw Error("Page unavailable");
  } finally {
    await vm.stop().catch(() => undefined);
  }
}
