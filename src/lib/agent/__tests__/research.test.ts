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

it("recognizes height keywords only for explicit height questions and keeps private words blocked", () => {
  const request = "Recherchiere im Hintergrund: Wie hoch ist der Hamburger Michel?; Wie hoch ist die Elbphilharmonie in Hamburg?";
  expect(publicQuery(request, ["Hamburger Michel", "Höhe"], ["Jens"])).toBe("hamburger michel höhe");
  expect(publicQuery(request, ["Elbphilharmonie Hamburg", "Höhe", "Meter"], ["Jens"])).toBe("elbphilharmonie hamburg höhe meter");
  expect(publicQuery("Elbphilharmonie Hamburg", ["Elbphilharmonie", "Höhe"], ["Jens"])).toBeUndefined();
  expect(publicQuery(request, ["Hamburger Michel", "Höhe"], ["Michel"])).toBeUndefined();
  expect(publicQuery(request, ["Elbphilharmonie", "Höhe", "Mietvertrag"], ["Jens"])).toBeUndefined();
  expect(publicQuery(request, ["Höhe", "Meter"], ["Jens"])).toBeUndefined();
});
