import { describe, it, expect, vi } from "vitest";
import {
  lastCitedDocument,
  estimateTokens,
  appendUnpersistedClientSuffix,
  loadConversationMessages,
  replaceAssistantMessage,
  saveAssistantMessage,
  truncateHistory,
  rowsToHistory,
  type ChatMessageRow,
} from "@/lib/ai/chat-history";
import type { HistoryMessage } from "@/lib/ai/chat";

// ---------------------------------------------------------------------------
// estimateTokens
// ---------------------------------------------------------------------------

describe("estimateTokens", () => {
  it("returns at least 1 for non-empty text", () => {
    expect(estimateTokens("a")).toBe(1);
  });

  it("returns 0 for empty text", () => {
    expect(estimateTokens("")).toBe(0);
  });

  it("approximates 4 chars per token", () => {
    expect(estimateTokens("abcdefgh")).toBe(2);
    expect(estimateTokens("abcdefghij")).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// truncateHistory
// ---------------------------------------------------------------------------

describe("truncateHistory", () => {
  it("returns history as-is when under MIN_MESSAGES_TO_KEEP", () => {
    const history: HistoryMessage[] = [
      { role: "user", content: "Hallo" },
      { role: "assistant", content: "Hi!" },
    ];
    expect(truncateHistory(history)).toBe(history);
  });

  it("returns all messages when within token budget", () => {
    const history: HistoryMessage[] = [];
    for (let i = 0; i < 20; i++) {
      history.push({ role: i % 2 === 0 ? "user" : "assistant", content: `Msg ${i}` });
    }
    const result = truncateHistory(history);
    expect(result).toHaveLength(20);
  });

  it("truncates from the front when token budget exceeded", () => {
    const history: HistoryMessage[] = [];
    // Create 100 messages with large content to exceed the 16k token budget.
    // Each message ~200 chars → ~50 tokens. 100 messages → ~5000 tokens.
    // Need more to exceed 16k: 400 messages × 50 tokens = 20k tokens.
    for (let i = 0; i < 400; i++) {
      history.push({
        role: i % 2 === 0 ? "user" : "assistant",
        content: "x".repeat(200) + `-${i}`,
      });
    }
    const result = truncateHistory(history);
    // Should be truncated (fewer than 400).
    expect(result.length).toBeLessThan(400);
    // Should keep the most recent messages.
    expect(result[result.length - 1].content).toContain("-399");
    // Should keep at least MIN_MESSAGES_TO_KEEP (6).
    expect(result.length).toBeGreaterThanOrEqual(6);
  });

  it("always keeps at least MIN_MESSAGES_TO_KEEP (6)", () => {
    const history: HistoryMessage[] = [];
    // Create 10 messages with very large content to far exceed the budget.
    for (let i = 0; i < 10; i++) {
      history.push({
        role: i % 2 === 0 ? "user" : "assistant",
        content: "x".repeat(100_000),
      });
    }
    const result = truncateHistory(history);
    expect(result.length).toBeGreaterThanOrEqual(6);
  });
});

// ---------------------------------------------------------------------------
// rowsToHistory
// ---------------------------------------------------------------------------

describe("rowsToHistory", () => {
  it("converts basic user and assistant rows", () => {
    const rows: ChatMessageRow[] = [
      {
        id: "1",
        conversation_id: "conv-1",
        family_id: "fam-1",
        role: "user",
        content: "Was muss ich erledigen?",
        sources: null,
        card: null,
        actions: null,
        feedback: null,
        created_at: "2026-07-01T10:00:00Z",
      },
      {
        id: "2",
        conversation_id: "conv-1",
        family_id: "fam-1",
        role: "assistant",
        content: "Du hast 2 Aufgaben.",
        sources: null,
        card: null,
        actions: null,
        feedback: null,
        created_at: "2026-07-01T10:00:01Z",
      },
    ];

    const history = rowsToHistory(rows);
    expect(history).toHaveLength(2);
    expect(history[0]).toEqual({ role: "user", content: "Was muss ich erledigen?" });
    expect(history[1]).toEqual({ role: "assistant", content: "Du hast 2 Aufgaben." });
  });

  it("appends source names and answer-bearing excerpts to assistant history", () => {
    const rows: ChatMessageRow[] = [
      {
        id: "1",
        conversation_id: "conv-1",
        family_id: "fam-1",
        role: "assistant",
        content: "Ich habe folgendes gefunden.",
        sources: [
          { document_id: "doc-1", title: "Kita-Brief", excerpt: "...", score: 0.9 },
          { document_id: "doc-2", title: "Stromrechnung", excerpt: "...", score: 0.8 },
        ],
        card: null,
        actions: null,
        feedback: null,
        created_at: "2026-07-01T10:00:01Z",
      },
    ];

    const history = rowsToHistory(rows);
    expect(history).toHaveLength(1);
    expect(history[0].content).toContain("[Belege der vorherigen Antwort]");
    expect(history[0].content).toContain(
      "1. Familien-Unterlage: Kita-Brief — ...",
    );
    expect(history[0].content).toContain(
      "2. Familien-Unterlage: Stromrechnung — ...",
    );
  });

  it("does not append source annotation when sources is null", () => {
    const rows: ChatMessageRow[] = [
      {
        id: "1",
        conversation_id: "conv-1",
        family_id: "fam-1",
        role: "assistant",
        content: "Hallo!",
        sources: null,
        card: null,
        actions: null,
        feedback: null,
        created_at: "2026-07-01T10:00:01Z",
      },
    ];

    const history = rowsToHistory(rows);
    expect(history[0].content).toBe("Hallo!");
  });
});

describe("chat history persistence", () => {
  it("loads the newest rows and returns them oldest-first", async () => {
    const rows = [
      { id: "new", created_at: "2026-09-02T10:00:00Z" },
      { id: "old", created_at: "2026-09-01T10:00:00Z" },
    ];
    const order = vi.fn().mockReturnThis();
    const builder = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order,
      limit: vi.fn().mockResolvedValue({ data: rows, error: null }),
    };
    const client = {
      from: vi.fn(() => builder),
    } as unknown as Parameters<typeof loadConversationMessages>[0];

    const result = await loadConversationMessages(client, "conv-1", 2);

    expect(builder.select).toHaveBeenCalledWith("*");
    expect(order).toHaveBeenCalledWith("created_at", { ascending: false });
    expect(result.map((row) => row.id)).toEqual(["old", "new"]);
  });

  it("surfaces history read failures so callers can use client fallback", async () => {
    const failure = new Error("history unavailable");
    const builder = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: null, error: failure }),
    };
    const client = {
      from: vi.fn(() => builder),
    } as unknown as Parameters<typeof loadConversationMessages>[0];

    await expect(
      loadConversationMessages(client, "conv-1"),
    ).rejects.toBe(failure);
  });

  it("persists response state and the single suggested follow-up", async () => {
    let payload: Record<string, unknown> | null = null;
    const builder = {
      insert: vi.fn((value: Record<string, unknown>) => {
        payload = value;
        return builder;
      }),
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: { id: "message-1" },
        error: null,
      }),
    };
    const client = {
      from: vi.fn(() => builder),
    } as unknown as Parameters<typeof saveAssistantMessage>[0];

    await saveAssistantMessage(client, {
      conversationId: "conv-1",
      familyId: "fam-1",
      content: "Nur teilweise gefunden.",
      sources: [],
      card: null,
      responseState: "partial",
      suggestion: {
        label: "Weiter suchen",
        prompt: "Suche in weiteren Unterlagen.",
      },
    });

    expect(payload).toMatchObject({
      response_state: "partial",
      suggestion: {
        label: "Weiter suchen",
        prompt: "Suche in weiteren Unterlagen.",
      },
    });
  });

  it("does not write the absent legacy rating column when an answer is replaced", async () => {
    let payload: Record<string, unknown> | null = null;
    const builder = {
      update: vi.fn((value: Record<string, unknown>) => {
        payload = value;
        return builder;
      }),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { id: "message-1" },
        error: null,
      }),
    };
    const client = {
      from: vi.fn(() => builder),
    } as unknown as Parameters<typeof replaceAssistantMessage>[0];

    await replaceAssistantMessage(client, {
      messageId: "message-1",
      familyId: "fam-1",
      content: "Verbesserte Antwort.",
      sources: [],
      card: null,
    });

    expect(payload).not.toHaveProperty("feedback");
  });
});

describe("appendUnpersistedClientSuffix", () => {
  it("appends only turns after an exact server-verified anchor", () => {
    const server: HistoryMessage[] = [
      { role: "user", content: "Wann ist der Termin?" },
    ];
    const client: HistoryMessage[] = [
      { role: "user", content: "Wann ist der Termin?" },
      { role: "assistant", content: "Am 12. September." },
    ];

    expect(appendUnpersistedClientSuffix(server, client)).toEqual(client);
  });

  it("does not replace server history without an exact anchor", () => {
    const server: HistoryMessage[] = [
      { role: "assistant", content: "Persistierte Antwort" },
    ];
    const untrustedClient: HistoryMessage[] = [
      { role: "assistant", content: "Andere Antwort" },
    ];

    expect(
      appendUnpersistedClientSuffix(server, untrustedClient),
    ).toBe(server);
  });
});

describe("lastCitedDocument", () => {
  const source = { document_id: "doc-1", title: "Test", excerpt: "Text", quote: "Text", score: 1, cited: true };
  const row: ChatMessageRow = {
    id: "1", conversation_id: "conv", family_id: "fam", role: "assistant", content: "Antwort",
    sources: [source], card: null, actions: null, feedback: null, created_at: "", response_state: "conflict",
  };

  it("recognizes multiple quotes from a single family document", () => {
    expect(lastCitedDocument({ ...row, sources: [source, source] }, "fam")).toEqual({ documentId: "doc-1", messageId: "1" });
  });

  it.each<Partial<ChatMessageRow>>([
    { family_id: "other" }, { role: "user" }, { sources: [] }, { response_state: "partial" },
    { sources: [source, { ...source, document_id: "doc-2" }] },
    { sources: [{ ...source, origin: "web" }] }, { sources: [{ ...source, cited: false }] },
  ])("ignores an unsuitable anchor %j", change => {
    expect(lastCitedDocument({ ...row, ...change }, "fam")).toBeUndefined();
  });
});
