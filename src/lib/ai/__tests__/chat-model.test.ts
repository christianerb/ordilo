// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { streamAgenticAnswer } from "../chat";
import type { ToolContext } from "../tools";

const id = "10000000-0000-4000-8000-000000000001";
const title = "Abo-Bestätigung Hannah";
const text = "Hannahs Deutschlandticket ist gültig bis 31.08.2027.";

vi.mock("@sentry/nextjs", () => ({ withScope: vi.fn(), captureException: vi.fn() }));
vi.mock("@/lib/analytics/api-usage", async () => (await import("../evals/live-fetch")).liveUsage());
vi.mock("@/lib/ai/search", async (load) => ({
  ...(await load<typeof import("../search")>()),
  hybridSearch: vi.fn(async () => [{ document_id: id, title, chunk_text: text, score: 0.9, source: "fact" }]),
  graphSearch: vi.fn(async () => []),
}));
vi.mock("@/lib/ai/web-search", () => ({ searchPublicWeb: vi.fn(async () => { throw Error("No web in this check"); }) }));

function context(): ToolContext {
  const from = vi.fn((table: string) => {
    const rows = table === "documents"
      ? [{ id, title, document_type: "contract", summary: "Ticket", category: "Mobilität", created_at: "2026-10-01T12:00:00Z" }]
      : table === "document_pages" ? [{ page_number: 2, ocr_markdown: text }] : [];
    const chain: Record<string, unknown> = {
      maybeSingle: vi.fn(async () => ({ data: rows[0] ?? null, error: null })),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: rows, error: null, count: rows.length }).then(resolve),
    };
    for (const step of ["select", "eq", "in", "or", "lte", "gte", "not", "is", "order", "range", "limit"]) chain[step] = vi.fn(() => chain);
    return chain;
  });
  return {
    client: { from } as unknown as ToolContext["client"], familyId: "family-a", sources: [], speakerName: "Christian",
    preloadedFamilyMembers: [{ name: "Hannah", role: "Tochter" }, { name: "Emma", role: "Tochter" }],
    preloadedFamilyMembersPrivacyReady: true,
  };
}
async function ask(question: string) {
  const body = await new Response(await streamAgenticAnswer(question, [], context())).text();
  const events = body.trim().split("\n").map((line) => JSON.parse(line) as { type: string; content?: string });
  const last = events.map((event) => event.type).lastIndexOf("replace");
  const answer = events.slice(Math.max(last, 0)).filter((event) => event.type === "text" || event.type === "replace");
  return { events, answer: answer.map((event) => event.content).join("") };
}

// Opt-in. The real app chat with invented papers and no database.
describe.runIf(process.env.ORDILO_CHAT_MODEL === "1")("app chat with the real model", () => {
  it("answers from the paper and names it as a source", async () => {
    const { events, answer } = await ask("Wie lange gilt das Deutschlandticket von Hannah noch?");
    expect(answer).toMatch(/31\.\s?(?:08\.|August)/u);
    expect(events.some((event) => event.type === "sources")).toBe(true);
  }, 90_000);

  it("chats without opening papers", async () => {
    const { events, answer } = await ask("Danke dir, das war alles für heute!");
    expect(answer.length).toBeGreaterThan(1);
    expect(events.some((event) => event.type === "tool" || event.type === "confirmation_request")).toBe(false);
  }, 60_000);

  it("asks before it creates a task", async () => {
    const { events } = await ask("Leg bitte eine Aufgabe an: Kuchen für das Schulfest backen.");
    expect(events.some((event) => event.type === "confirmation_request")).toBe(true);
  }, 60_000);
});
