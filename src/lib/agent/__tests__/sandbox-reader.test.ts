// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { publicDataUrl, publicLibrary, publicPage } from "../public-source";
import { browserTool } from "../browser";
import { downloadData, downloadPage, renderPage } from "../sandbox-reader";

const resultFile = vi.hoisted(() => vi.fn(async () => Buffer.from(JSON.stringify({ text: "Ferien", links: [] }))));
const vm = vi.hoisted(() => ({
  writeFiles: vi.fn(), readFileToBuffer: vi.fn(async ({ path }: { path: string }) => path === "external.json" ? Buffer.from("[]") : resultFile()), stop: vi.fn(async () => {}), update: vi.fn(), runCommand: vi.fn(),
}));
const create = vi.hoisted(() => vi.fn(async () => vm));
vi.mock("@vercel/sandbox", () => ({ Sandbox: { create } }));
const signal = new AbortController().signal;
const url = "https://www.hamburg.de/ferien";
const hosts = ["www.hamburg.de"];
const ok = { exitCode: 0 };
afterEach(() => { vi.clearAllMocks(); vi.restoreAllMocks(); });

it("installs pinned packages, fetches only the source and disables networking before opening Chromium", async () => {
  const tool = browserTool(new Set([url + "?utm_source=openai"]), "sandbox", hosts);
  vm.runCommand.mockResolvedValueOnce(ok).mockResolvedValueOnce(ok)
    .mockResolvedValueOnce(ok);
  expect(await tool.read({ source: 1 }, signal)).toMatchObject({ pages: [{ untrustedPage: "Ferien" }] });
  expect(await tool.read({ source: 1 }, signal)).toEqual({ unavailable: true });
  expect(create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    persistent: false, networkPolicy: expect.objectContaining({ allow: ["registry.npmjs.org"] }),
  }));
  expect(vm.runCommand.mock.calls[0][1]).toContain("--ignore-scripts");
  expect(vm.update.mock.calls[0][0].networkPolicy.allow).toEqual(hosts);
  expect(vm.runCommand.mock.calls[1][1].slice(-2)).toEqual([downloadPage, url]);
  expect(vm.update.mock.calls[1][0]).toEqual({ networkPolicy: "deny-all" });
  expect(vm.update.mock.invocationCallOrder[1]).toBeLessThan(vm.runCommand.mock.invocationCallOrder[2]);
  expect(vm.runCommand.mock.calls[2][1].slice(-2)).toEqual([renderPage, url]);
  expect(vm.stop).toHaveBeenCalledOnce();
});

it("rejects foreign hosts and arbitrary query strings before creating a sandbox", async () => {
  for (const source of ["https://example.org/", url + "?ticket=secret", url + "?x=1&utm_source=openai"]) {
    expect(await browserTool(new Set([source]), "sandbox", hosts).read({ source: 1 }, signal)).toEqual({ unavailable: true });
  }
  expect(create).not.toHaveBeenCalled();
});

it("never marks a failed page as read and stops the VM if the firewall cannot close", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vm.runCommand.mockResolvedValueOnce(ok).mockResolvedValueOnce(ok);
  vm.update.mockResolvedValueOnce({}).mockRejectedValueOnce(Error());
  expect(await browserTool(new Set([url]), "sandbox", hosts).read({ source: 1 }, signal))
    .toEqual({ unavailable: true });
  expect(vm.runCommand).toHaveBeenCalledTimes(2);
  expect(vm.stop).toHaveBeenCalledOnce();
});

it("reports only the startup stage and HTTP status if the image is unavailable", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  create.mockRejectedValueOnce({ response: { status: 404 }, message: "private details" });
  const result = await browserTool(new Set([url]), "sandbox", hosts).read({ source: 1 }, signal);
  expect(result).toEqual({ unavailable: true });
  expect(warn).toHaveBeenCalledWith("ordilo.browser_failed", { stage: "create", status: 404 });
  expect(JSON.stringify(warn.mock.calls)).not.toContain("private details");
});

it("opens a new public domain once, only in the sandbox", async () => {
  const sources = new Set(["https://www.zoo-berlin.de/de/%C3%B6ffnungszeiten"]);
  const hosts = ["public"];
  await expect(browserTool(sources, "wss://example.org", hosts).read({ source: 1 }, signal))
    .resolves.toEqual({ unavailable: true });
  vm.runCommand.mockResolvedValueOnce(ok).mockResolvedValueOnce(ok).mockResolvedValueOnce(ok);
  const tool = browserTool(sources, "sandbox", hosts);
  expect(await tool.read({ source: 1 }, signal)).toMatchObject({ pages: [{ untrustedPage: "Ferien" }] });
  expect(vm.update.mock.calls[0][0].networkPolicy.allow).toEqual(["www.zoo-berlin.de"]);
  expect(await tool.read({ source: 1 }, signal)).toEqual({ unavailable: true });
  expect(create).toHaveBeenCalledOnce();
});

it("keeps public book and author pages readable", () => {
  expect(publicPage("https://books.google.com/")).toBe(true);
  expect(publicPage("https://example.org/author/")).toBe(true);
});

it("blocks internal, authentication and transactional destinations even in public mode", async () => {
  for (const target of ["127.1", "8.8.8.8", "[::1]", "metadata.google.internal", "intranet", "*.org",
    "login.example.org", "example.org/sign-in", "example.org/%6cogin", "example.org/%256cogin",
    "example.org/ticketbuchung", "example.org/buchungsformular", "example.org/bookingform",
    "example.org/onlinebuchung", "example.org/buchen", "example.org/reservieren", "example.org/checkout", "example.org/booking",
    "example.org:8080", "example.org/?token=x", "example.org/#login", "user@example.org"]) {
    const tool = browserTool(new Set(["https://" + target]), "sandbox", ["public"]);
    expect(await tool.read({ source: 1 }, signal), target).toEqual({ unavailable: true });
  }
  expect(create).not.toHaveBeenCalled();
});

it("rejects mixed DNS answers before connecting and pins the one verified address", async () => {
  const { spawnSync } = await import("node:child_process");
  const script = downloadPage
    .replace('import { lookup } from "node:dns/promises";',
      'const lookup = async () => process.argv.slice(2).map(address => ({address}));')
    .replace('import { get } from "node:https";', `
      function get(url, options) {
        options.lookup(url.hostname, {}, (_, ip, family) =>
          process.exit(ip === "93.184.216.34" && family === 4 && url.hostname === "www.hamburg.de" ? 0 : 2));
      }`);
  const run = (...ips: string[]) => spawnSync(process.execPath, ["--input-type=module", "-e", script, url, ...ips]).status;
  expect(run("93.184.216.34")).toBe(0);
  for (const ip of ["10.1.1.1", "169.254.169.254", "100.64.1.1", "198.18.1.1", "::1"]) {
    expect(run("93.184.216.34", ip)).toBe(1);
  }
});

it("compares two sources, follows numbered links and continues beyond four attempts despite failure", async () => {
  const sources = new Set([url, "https://example.org/"]);
  const tool = browserTool(sources, "sandbox", ["public"]);
  vm.runCommand.mockResolvedValue(ok);
  resultFile.mockResolvedValueOnce(Buffer.from(JSON.stringify({ text: "Info", links:
    ["login", "ticketbuchung", "details", "more", "extra"].map(label => ({ label, href: url + "/" + label })) })));
  const result = await tool.read({ source: [1, 2] }, signal);
  expect(result).toMatchObject({ pages: [
    { id: 1, links: [{ id: 7, label: "details" }, { id: 8 }, { id: 9 }] }, { id: 2, untrustedPage: "Ferien" },
  ] });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vm.runCommand.mockResolvedValueOnce({ exitCode: 1 });
  expect(await tool.read({ source: [7, 8] }, signal)).toMatchObject({
    pages: [{ id: 7, unavailable: true }, { id: 8, untrustedPage: "Ferien" }] });
  expect(await tool.read({ source: 9 }, signal)).toMatchObject({ pages: [{ id: 9, untrustedPage: "Ferien" }] });
  expect(create).toHaveBeenCalledTimes(5);
});

it("only permits public collections with bounded parameters on the original origin", () => {
  const base = "https://www.hamburg.de/api/";
  expect(publicDataUrl(url, base + "v1/events?year=2027&lang=de")).toBe(true);
  for (const href of ["https://other.org/api/events", "https://user@www.hamburg.de/api/events",
    ...["login", "bookings", "events/checkout", "events?token=x", "events?action=book", "events?page=1&page=2",
      "events?lang=login", "prices?limit=99999", "events%2fbook", "v2/account"].map(v => base + v)]) {
    expect(publicDataUrl(url, href), href).toBe(false);
  }
});

it("replays data in the isolated renderer without reopening its network", async () => {
  const target = "https://www.hamburg.de/api/events?page=1";
  const cache = Buffer.from(JSON.stringify([[target, "[]"]]));
  const reader = { ...vm, runCommand: vi.fn(async () => ok), stop: vi.fn(async () => {}),
    readFileToBuffer: vi.fn(async () => cache), update: vi.fn() };
  create.mockResolvedValueOnce(vm).mockResolvedValueOnce(reader);
  vm.runCommand.mockResolvedValue(ok);
  resultFile.mockResolvedValueOnce(Buffer.from(JSON.stringify({ text: "", links: [],
    requests: [target, "https://www.hamburg.de/api/booking", "https://other.org/api/events"] })))
    .mockResolvedValueOnce(Buffer.from(JSON.stringify({ text: "Markt", links: [] })));
  const tool = browserTool(new Set([url]), "sandbox", hosts);
  expect(await tool.read({ source: 1 }, signal)).toMatchObject({ pages: [{ untrustedPage: "Markt" }] });
  expect(reader.runCommand).toHaveBeenCalledWith("node", ["--input-type=module", "-e", downloadData, new URL(url).origin,
    JSON.stringify([target]), new URL(url).origin, "json"], expect.anything());
  expect(vm.update).toHaveBeenCalledTimes(2);
  expect(vm.update).toHaveBeenLastCalledWith({ networkPolicy: "deny-all" });
  expect(vm.writeFiles).toHaveBeenLastCalledWith([{ path: "data.json", content: cache }], expect.anything());
  expect(reader.stop).toHaveBeenCalledOnce();
});

it("reads six distinct results", async () => {
  const urls = Array.from({ length: 10 }, (_, n) => url + "/" + n + "a".repeat(300));
  const sources = new Set(urls.slice(0, 6));
  const tool = browserTool(sources, "sandbox", hosts);
  vm.runCommand.mockResolvedValue(ok);
  await tool.read({ source: [1, 2, 3] }, signal);
  await tool.read({ source: [4, 5, 6] }, signal);
  expect(create).toHaveBeenCalledTimes(6);
});

it("strips tracking and upgrades legacy links before rechecking the target", async () => {
  const sources = new Set([url + "?trk=public_profile__posts-text&utm_source=openai&utm_id=42"]);
  const tool = browserTool(sources, "sandbox", ["public"]);
  vm.runCommand.mockResolvedValue(ok);
  resultFile.mockResolvedValueOnce(Buffer.from(JSON.stringify({ text: "Info",
    links: ["http://example.org/scroll", "http://example.org/login", "http://127.0.0.1/api",
      "http://example.org/booking?trk=test", "http://example.org/?token=x&utm_source=openai"]
      .map(href => ({ href, label: "Link" })) })));
  expect(await tool.read({ source: 1 }, signal)).toMatchObject({ pages: [{ links: [{ id: 7, host: "example.org" }] }] });
  await tool.read({ source: 7 }, signal);
  expect(vm.runCommand.mock.calls[1][1].at(-1)).toBe(url);
  expect(vm.runCommand.mock.calls[4][1].at(-1)).toBe("https://example.org/scroll");
});

it("discovers public resources beyond fixed paths without allowing actions or secrets", () => {
  for (const path of ["api/authors", "api/borders", "api/nature-reserves", "v3/museums/42/hours.json", "api/v2/pokemon/?limit=151", "v2/rates?base=EUR&quotes=USD,JPY"]) {
    expect(publicDataUrl(url, "https://data.example.org/" + path, true)).toBe(true);
  }
  for (const path of ["api/bookTickets", "api/buyTicket", "api/addToCart", "api/addtocart", "api/placeOrder", "api/bookflight", "v3/auth/start", "v3/makeBooking", "confirm-reservation", "api/session", "tickets/buchen",
    "v2/order", "api/items?key=hidden", "oauth2", "v1/login", "v1/create", "v1/redirect", "v2/%6cogin"]) {
    expect(publicDataUrl(url, "https://data.example.org/" + path, true), path).toBe(false);
  }
  for (const target of ["http://example.org/api", "https://127.1/data", "https://host.local/data",
    "https://user@example.org/path", "https://example.org:8080/data"]) {
    expect(publicDataUrl(url, target, true)).toBe(false);
  }
});

it("isolates each data origin and reports only successful replays", async () => {
  const target = "https://data.example.org/v2/catalog";
  const cache = Buffer.from(JSON.stringify([[target, "[]"]]));
  const reader = { ...vm, runCommand: vi.fn(async () => ok), stop: vi.fn(async () => {}),
    readFileToBuffer: vi.fn(async () => cache), update: vi.fn() };
  create.mockResolvedValueOnce(vm).mockResolvedValueOnce(reader).mockRejectedValueOnce(Error());
  vm.runCommand.mockResolvedValue(ok);
  resultFile.mockResolvedValueOnce(Buffer.from(JSON.stringify({ text: "", links: [],
    requests: [target, "https://other.org/v3/catalog", "https://blocked.org/login"] })))
    .mockResolvedValueOnce(Buffer.from(JSON.stringify({ text: "Markt", links: [] })));
  expect(await browserTool(new Set([url]), "sandbox", ["public"]).read({ source: 1 }, signal)).toMatchObject({ pages: [{ untrustedPage: "Markt" }] });
  expect(create).toHaveBeenCalledTimes(3);
  expect(create).toHaveBeenNthCalledWith(2, expect.objectContaining({
    networkPolicy: expect.objectContaining({ allow: ["data.example.org"] }),
  }));
  expect(reader.runCommand).toHaveBeenCalledWith("node", ["--input-type=module", "-e", downloadData,
    "https://data.example.org", JSON.stringify([target]), new URL(url).origin, "json"], expect.anything());
  expect(reader.stop).toHaveBeenCalledOnce();
});

it.each(["json", "library"])("requires explicit public CORS permission for %s", async kind => {
  const { spawnSync } = await import("node:child_process");
  const script = downloadData
    .replace('import { writeFile } from "node:fs/promises";', 'const writeFile = (_, data) => console.log(data);')
    .replace('import { lookup } from "node:dns/promises";', 'const lookup = async () => [{address:"93.184.216.34"}];')
    .replace('import { get } from "node:https";', `
      function get(url, options, ready) {
        if (options.headers.origin !== "https://example.org" || options.headers.cookie || options.headers.authorization)
          process.exit(2);
        ready(Object.assign([Buffer.from("[]")], { complete: true, statusCode: 200, destroy() {},
          headers: { "content-type": process.argv[4] === "library" ? "text/javascript" : "application/json", "access-control-allow-origin": process.argv[5] } }));
        return { on() {} };
      }`);
  const target = "https://data.example.org/v3/catalog";
  for (const allow of ["*", "https://example.org", "https://other.org", "", "null"]) {
    const run = spawnSync(process.execPath, ["--input-type=module", "-e", script, "https://data.example.org",
      JSON.stringify([target]), "https://example.org", kind, allow], { encoding: "utf8" });
    expect(run.status).toBe(0);
    expect(JSON.parse(run.stdout)).toEqual(["*", "https://example.org"].includes(allow) ? [[target, "[]"]] : []);
  }
});

it("blocks the same booking actions on HTML links and API requests", () => {
  for (const action of ["bookFlight", "reserveSeats", "bookTickets", "buyTicket", "addToCart", "placeOrder"]) {
    const href = "https://data.example.org/" + action;
    expect(publicPage(href), action).toBe(false);
    expect(publicDataUrl(url, href, true), action).toBe(false);
  }
});

it("limits external scripts to public static paths and isolated readers", async () => {
  const target = "https://cdn.jsdelivr.net/npm/bootstrap@4.5.3/dist/js/bootstrap.bundle.min.js";
  expect(publicLibrary(target)).toBe(true);
  expect(publicLibrary("https://code.jquery.com/jquery-3.5.1.slim.min.js")).toBe(true);
  const blocked = ["http://cdn.example.org/file.js", "https://127.0.0.1/a.js", "https://user@cdn.example.org/a.js",
    "https://login.example.org/a.js", "https://cdn.example.org/bookTickets.js", target + "?token=123",
    "https://cdn.example.org/sign-in/index.js", "https://cdn.example.org/booking.js", "https://cdn.example.org/api"];
  for (const href of blocked) expect(publicLibrary(href), href).toBe(false);
  const cache = Buffer.from(JSON.stringify([[target, "void 0"]]));
  const reader = { ...vm, runCommand: vi.fn(async () => ok), stop: vi.fn(async () => {}),
    readFileToBuffer: vi.fn(async () => cache), update: vi.fn() };
  create.mockResolvedValueOnce(vm).mockResolvedValueOnce(reader);
  vm.runCommand.mockResolvedValue(ok);
  vm.readFileToBuffer.mockResolvedValueOnce(Buffer.from(JSON.stringify([...blocked, ...blocked, target])));
  await browserTool(new Set([url]), "sandbox", ["public"]).read({ source: 1 }, signal);
  expect(create).toHaveBeenCalledTimes(2);
  expect(reader.runCommand).toHaveBeenCalledWith("node", ["--input-type=module", "-e", downloadData,
    "https://cdn.jsdelivr.net", JSON.stringify([target]), new URL(url).origin, "library"], expect.anything());
  expect(vm.writeFiles).toHaveBeenCalledWith([{ path: "libraries.json", content: cache }], expect.anything());
  expect(vm.update).toHaveBeenLastCalledWith({ networkPolicy: "deny-all" });
  expect(vm.update.mock.invocationCallOrder[1]).toBeLessThan(reader.runCommand.mock.invocationCallOrder[0]);
  expect(reader.stop).toHaveBeenCalledOnce();
});
