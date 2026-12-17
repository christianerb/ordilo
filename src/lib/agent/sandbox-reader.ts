import "server-only";
import lock from "./browser-runtime-lock.json";

// Executed inside an empty VM. No application files, credentials or chat history.
export const downloadPage = String.raw`
import { writeFile } from "node:fs/promises";
const response = await fetch(process.argv[1], {
  redirect: "error", signal: AbortSignal.timeout(6000),
  headers: { accept: "text/html", "accept-encoding": "identity" }
});
if (response.status !== 200 || !/^text\/html\b/i.test(response.headers.get("content-type") || "") ||
    Number(response.headers.get("content-length")) > 2000000) process.exit(1);
const bytes = [];
let size = 0;
for await (const part of response.body) {
  size += part.length;
  if (size > 2000000) process.exit(1);
  bytes.push(part);
}
if (!size) process.exit(1);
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
  const summaries = root.locator("details:not([open]) > summary");
  for (let i = 0; i < 3 && await summaries.count(); i++) {
    if (!await summaries.first().isVisible()) break;
    await summaries.first().click({ timeout: 600 });
  }
  const result = (await root.innerText()).replace(/\\s+/g," ").trim().slice(0,4000);
  if (!result) {
    console.error("empty-page", html.length, await main.count(), /captcha|challenge|robot/i.test(html), /Schulgruppen/i.test(html));
    process.exitCode = 4;
  } else await writeFile("/tmp/result.txt", result);
} finally { await browser.close(); }
`;

const policy = (host: string) => ({
  allow: [host],
  subnets: { deny: ["0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16",
    "172.16.0.0/12", "192.168.0.0/16", "224.0.0.0/4", "240.0.0.0/4"] },
});

// The caller supplies only a previously validated search result on the configured host list.
export async function inspectSandbox(url: string, parent: AbortSignal) {
  const { Sandbox } = await import("@vercel/sandbox");
  const signal = AbortSignal.any([parent, AbortSignal.timeout(25000)]);
  const vm = await Sandbox.create({ architecture: "amd64", persistent: false, timeout: 30000,
    networkPolicy: policy("registry.npmjs.org"), signal }).catch((error: unknown) => {
    const err = error as { name?: string; response?: { status?: number }; json?: { error?: { code?: string } } };
    const code = err?.json?.error?.code;
    const status = err?.response?.status;
    console.warn("ordilo.browser_failed", {
      stage: "create",
      hint: ["image", "runtime", "timeout", "subnet", "cidr", "network", "architecture", "region", "limit", "firewall", "oidc", "billing", "plan", "permission", "token", "schema"].filter(
        word => error instanceof Error && error.message.toLowerCase().includes(word)),
      status: Number.isInteger(status) ? status : undefined,
      reason: err?.name === "VercelOidcContextError" ? "identity" :
        code && /^(?:forbidden|not_found|bad_request|invalid_[a-z_]{1,24}|unauthorized|rate_limit_exceeded|payment_required)$/.test(code) ? code : "unavailable",
    });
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
    if (rendered.exitCode) {
      const stderr = await rendered.stderr();
      console.warn("ordilo.browser_render", { empty: stderr.match(/empty-page [0-9]+ [0-9]+ (?:true|false) (?:true|false)/)?.[0], dependencies: stderr.match(/shared libraries: (lib[\w.-]{2,40}\.so[\d.]*)/)?.[1], timeout: /Timeout/.test(stderr) });
      throw Error("Browser failed");
    }
    stage = "result";
    const bytes = await vm.readFileToBuffer({ path: "/tmp/result.txt" }, { signal });
    const text = bytes?.toString("utf8").trim();
    stage = !bytes ? "absent" : !text ? "empty" : "size";
    if (!text || text.length > 4000) throw Error("Invalid page");
    return text;
  } catch {
    console.warn("ordilo.browser_failed", { stage });
    throw Error("Page unavailable");
  } finally {
    await vm.stop().catch(() => undefined);
  }
}
