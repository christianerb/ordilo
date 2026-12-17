// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { browserTool, sourceLinks } from "../browser";
import { downloadPage, renderPage } from "../sandbox-reader";

const vm = vi.hoisted(() => ({
  writeFiles: vi.fn(), readFileToBuffer: vi.fn(async () => Buffer.from("Ferien")), stop: vi.fn(async () => {}), update: vi.fn(), runCommand: vi.fn(),
}));
const create = vi.hoisted(() => vi.fn(async () => vm));
vi.mock("@vercel/sandbox", () => ({ Sandbox: { create } }));
const signal = new AbortController().signal;
const url = "https://www.hamburg.de/ferien";
const hosts = ["www.hamburg.de"];
const ok = { exitCode: 0 };
afterEach(() => { vi.clearAllMocks(); vi.restoreAllMocks(); });

it("installs pinned packages, fetches only the source and disables networking before opening Chromium", async () => {
  const opened = vi.fn();
  const tool = browserTool(new Set([url + "?utm_source=openai"]), "sandbox", hosts, opened);
  vm.runCommand.mockResolvedValueOnce(ok).mockResolvedValueOnce(ok)
    .mockResolvedValueOnce(ok);
  expect(await tool.read({ source: 1 }, signal)).toEqual({ untrustedPage: "Ferien" });
  expect(await tool.read({ source: 1 }, signal)).toEqual({ unavailable: true });
  expect(create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    persistent: false, networkPolicy: expect.objectContaining({ allow: ["registry.npmjs.org"] }),
  }));
  expect(vm.runCommand.mock.calls[0][1]).toContain("--ignore-scripts");
  expect(vm.update.mock.calls[0][0].networkPolicy.allow).toEqual(hosts);
  expect(vm.runCommand.mock.calls[1][1].slice(-2)).toEqual([downloadPage, url]);
  expect(vm.update.mock.calls[1][0]).toEqual({ networkPolicy: "deny-all" });
  expect(vm.update.mock.invocationCallOrder[1]).toBeLessThan(vm.runCommand.mock.invocationCallOrder[2]);
  expect(vm.runCommand.mock.calls[2][1].at(-1)).toBe(renderPage);
  expect(opened).toHaveBeenCalledExactlyOnceWith(url);
  expect(vm.stop).toHaveBeenCalledOnce();
});

it("retains other citations and labels only the opened page once", () => {
  const other = "https://example.org/";
  expect(sourceLinks(new Set([other, url + "?utm_source=openai", url]), url))
    .toBe("\n\n" + other + "\nIm Browser gelesen · " + url);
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
  const opened = vi.fn();
  expect(await browserTool(new Set([url]), "sandbox", hosts, opened).read({ source: 1 }, signal))
    .toEqual({ unavailable: true });
  expect(vm.runCommand).toHaveBeenCalledTimes(2);
  expect(opened).not.toHaveBeenCalled();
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
