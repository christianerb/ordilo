import { expect, it, vi } from "vitest";
import { publicQuery, webTool } from "../research";
import { searchPublicWeb } from "@/lib/ai/web-search";

vi.mock("@/lib/ai/web-search", async original => ({
  ...await original<typeof import("@/lib/ai/web-search")>(), searchPublicWeb: vi.fn(),
}));
it("blocks family names, prior-turn words and sensitive content", () => {
  expect(publicQuery("Anna möchte nach Palma", ["Anna", "Palma"], ["Anna"])).toBeUndefined();
  expect(publicQuery("Schau mal Mallorca", ["Mallorca", "Schulmappe"], [])).toBeUndefined();
  expect(publicQuery("Mein Passwort ist privat", ["privat"], [])).toBeUndefined();
  expect(publicQuery("Was kostet Mallorca?", ["Mallorca", "Direktflug"], [])).toBe("mallorca direktflug");
});
it("requires a privacy filter, isolates queries and attaches only validated sources once", async () => {
  const sources = new Set<string>();
  const signal = new AbortController().signal;
  const args = { keywords: ["Mallorca"] };
  await expect(webTool("Mallorca", async () => { throw Error(); }, sources).read(args, signal)).rejects.toThrow();
  expect(searchPublicWeb).not.toHaveBeenCalled();
  vi.mocked(searchPublicWeb).mockResolvedValue({ query: "mallorca", summary: "Insel", sources:
    ["https://example.org/", "http://localhost/"].map(url => ({ document_id: "web", title: "", excerpt: "", score: 1, url })) });
  const tool = webTool("Mallorca", async () => [], sources);
  await tool.read(args, signal);
  await tool.read(args, signal);
  expect([...sources]).toEqual(["https://example.org/"]);
  expect(searchPublicWeb).toHaveBeenCalledOnce();
});
