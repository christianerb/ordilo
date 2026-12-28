import { expect, it, vi } from "vitest";
import { protectedNames, publicQuery, webTool } from "../research";
import { searchPublicWeb } from "@/lib/ai/web-search";

vi.mock("@/lib/ai/web-search", async original => ({
  ...await original<typeof import("@/lib/ai/web-search")>(), searchPublicWeb: vi.fn(),
}));
it("blocks family names, prior-turn words and sensitive content", () => {
  expect(publicQuery("Anna möchte nach Palma", ["Anna", "Palma"], ["Anna"])).toBeUndefined();
  expect(publicQuery("Schau mal Mallorca", ["Mallorca", "Schulmappe"], ["Jens"])).toBeUndefined();
  expect(publicQuery("Mein Passwort ist privat", ["privat"], ["Jens"])).toBeUndefined();
  expect(publicQuery("Was kostet Mallorca?", ["Mallorca", "Direktflug"], ["Jens"])).toBe("mallorca direktflug");
});
it("requires a privacy filter, isolates queries and attaches only validated sources once", async () => {
  const sources = new Set<string>();
  const signal = new AbortController().signal;
  const args = { keywords: ["Mallorca"] };
  await expect(webTool("Mallorca", async () => { throw Error(); }, sources).read(args, signal)).rejects.toThrow();
  expect(searchPublicWeb).not.toHaveBeenCalled();
  vi.mocked(searchPublicWeb).mockResolvedValue({ query: "mallorca", summary: "Insel", sources:
    ["https://example.org", "https://example.org/?utm_source=openai", "https://example.org/", "http://localhost/", "https://other.org/"].map(url => ({ document_id: "web", title: "", excerpt: "", score: 1, url })) });
  const tool = webTool("Mallorca", async () => ["Jens"], sources);
  await tool.read(args, signal);
  await tool.read(args, signal);
  expect([...sources]).toEqual(["https://example.org/", "https://other.org/"]);
  expect(searchPublicWeb).toHaveBeenCalledOnce();
});

it("requires a verified speaker and filters their name before searching", () => {
  const members = [{ name: "Jens", linked_user_id: "actor" }];
  expect(() => protectedNames("other", members)).toThrow();
  expect(publicQuery("Suche Flüge für Jens", ["Flüge", "Jens"], [])).toBeUndefined();
  expect(publicQuery("Suche Flüge für Jens", ["Flüge", "Jens"], protectedNames("actor", members))).toBeUndefined();
});

it("deduplicates repeated provider words before applying the search limit", () => {
  const message = "Zoo Tierpark Berlin Leipzig Dresden Hannover Öffnungszeiten Dezember";
  expect(publicQuery(message, ["Zoo Berlin", "Tierpark Berlin", "Zoo Leipzig", "Zoo Dresden", "Zoo Hannover", "Öffnungszeiten", "Dezember"], ["Jens"]))
    .toBe("zoo berlin tierpark leipzig dresden hannover öffnungszeiten dezember");
});

it.each([
  ["Wie hoch ist der Hamburger Michel?", ["Hamburger Michel", "Höhe", "Meter"], ["Hamburger Michel", "hoch"]],
  ["¿Cuánto tarda el tren a Toledo?", ["Toledo", "duración"], ["tren", "Toledo", "tarda"]],
  ["How deep is Lake Superior?", ["Lake Superior", "depth"], ["Lake Superior", "deep"]],
])("corrects a paraphrase before the only public search for %s", async (message, proposed, literal) => {
  const search = vi.mocked(searchPublicWeb).mockClear().mockResolvedValue({ query: "", summary: "", sources: [] });
  const tool = webTool(message, async () => ["Jens"], new Set());
  const signal = new AbortController().signal;
  expect(await tool.read({ keywords: proposed }, signal)).toEqual({ needsPublicKeywords: true, retryWithOriginalWords: true });
  expect(search).not.toHaveBeenCalled();
  await tool.read({ keywords: literal }, signal);
  await tool.read({ keywords: literal }, signal);
  expect(search).toHaveBeenCalledOnce();
  expect(search).toHaveBeenCalledWith(literal.join(" ").toLowerCase(), ["Jens"], signal);
});

it.each([
  ["Wie hoch ist der Hamburger Michel?", ["Hamburger Michel", "Höhe"], "Michel"],
  ["Wie hoch ist der Dom?", ["Dom", "Jens"], "Jens"],
  ["Was kostet der Vertrag in Hamburg?", ["Hamburg", "Preis"], "Jens"],
  ["Wie hoch ist der Dom?", ["Höhe", "Meter"], "Jens"],
])("does not retry a blocked or unanchored search for %s", async (message, keywords, name) => {
  const search = vi.mocked(searchPublicWeb).mockClear();
  const tool = webTool(message, async () => [name], new Set());
  const signal = new AbortController().signal;
  expect(await tool.read({ keywords }, signal)).toEqual({ needsPublicKeywords: true });
  expect(await tool.read({ keywords: ["hoch"] }, signal)).toEqual({ unavailable: true });
  expect(search).not.toHaveBeenCalled();
});

it("checks the speaker again on correction and never accepts a third attempt", async () => {
  const search = vi.mocked(searchPublicWeb).mockClear();
  const names = vi.fn().mockResolvedValueOnce(["Jens"]).mockResolvedValue(["Michel"]);
  const tool = webTool("Wie hoch ist der Hamburger Michel?", names, new Set());
  const signal = new AbortController().signal;
  await tool.read({ keywords: ["Hamburger Michel", "Höhe"] }, signal);
  expect(await tool.read({ keywords: ["Hamburger Michel", "hoch"] }, signal)).toEqual({ needsPublicKeywords: true });
  expect(await tool.read({ keywords: ["Hamburger", "hoch"] }, signal)).toEqual({ unavailable: true });
  expect(search).not.toHaveBeenCalled();
});
