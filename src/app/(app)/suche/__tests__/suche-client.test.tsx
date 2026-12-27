import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
  act,
} from "@testing-library/react";

import { SucheClient } from "@/app/(app)/suche/suche-client";
import type { SucheClientProps } from "@/app/(app)/suche/suche-client";

const mockOpenDocument = vi.fn();
const mockStartLive = vi.fn();
let mockLiveStatus = "idle";
vi.mock("@/lib/scan/scan-context", () => ({
  useDocumentViewer: () => ({
    openDocument: mockOpenDocument,
  }),
}));

vi.mock("@/lib/realtime/use-live-conversation", () => ({
  useLiveConversation: () => ({
    lastTranscript: "",
    start: mockStartLive,
    status: mockLiveStatus,
    stop: vi.fn(),
  }),
}));

// Wrap the real panel so tests can invoke the spoken-turn handler exactly
// the way the Live hook does when a delegation arrives.
let liveOnTurn: ((transcript: string) => Promise<string | null>) | null =
  null;
vi.mock("@/app/(app)/suche/live-conversation-panel", async (importOriginal) => {
  const mod =
    await importOriginal<
      typeof import("@/app/(app)/suche/live-conversation-panel")
    >();
  return {
    LiveConversationPanel: (
      props: Parameters<typeof mod.LiveConversationPanel>[0],
    ) => {
      liveOnTurn = props.onTurn;
      return <mod.LiveConversationPanel {...props} />;
    },
  };
});

// Mock next/navigation useRouter
const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
}));

// SucheClient no longer renders its own search bar — the composer lives
// once, globally, in the app shell's bottom bar (VAL-NAV), which submits
// queries by calling the handler SucheClient registers here via
// `setActiveHandler`. Capture it so tests can simulate the global
// composer submitting a query, exactly like the real integration does.
let activeHandler: ((query: string) => void) | null = null;
let composerBusy = false;

vi.mock("@/lib/search/active-search-context", () => ({
  useActiveSearch: () => ({
    setActiveHandler: (handler: ((query: string) => void) | null) => {
      activeHandler = handler;
    },
    submitQuery: (query: string) => activeHandler?.(query),
    busy: composerBusy,
    setBusy: (next: boolean) => {
      composerBusy = next;
    },
  }),
}));

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

const familyId = "fam-123";

const members = [
  { id: "m1", name: "Emma" },
  { id: "m2", name: "Hanna" },
  { id: "m3", name: "Christian" },
];

const documents = [
  {
    id: "doc-1",
    title: "Stromrechnung Juli",
    category: "Rechnungen",
    document_type: "invoice",
    persons: ["Emma"],
  },
  {
    id: "doc-2",
    title: "Kita-Brief für Emma",
    category: "Schule",
    document_type: "letter",
    persons: ["Emma"],
  },
  {
    id: "doc-3",
    title: "Arztbrief Hanna",
    category: "Gesundheit",
    document_type: "medical",
    persons: ["Hanna"],
  },
];

const defaultProps: SucheClientProps = {
  familyId,
  familyName: "Testfamilie",
  members,
  documents,
};

const src = (id: string, title: string, score = 0.8) => ({
  document_id: id,
  title,
  excerpt: "A",
  score,
});

// ---------------------------------------------------------------------------
// Stream mock helpers
// ---------------------------------------------------------------------------

/**
 * Create a Response with a ReadableStream body emitting NDJSON lines.
 */
function streamResponse(events: unknown[], ok = true): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const event of events) {
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      }
      controller.close();
    },
  });

  return new Response(stream, {
    status: ok ? 200 : 500,
    headers: { "Content-Type": "application/x-ndjson" },
  });
}

/** Response that never resolves (keeps loading state). */
function pendingResponse(): Promise<Response> {
  return new Promise(() => {});
}

// ---------------------------------------------------------------------------

beforeEach(() => {
  mockPush.mockClear();
  mockOpenDocument.mockClear();
  mockStartLive.mockClear();
  mockLiveStatus = "idle";
  liveOnTurn = null;
  composerBusy = false;
  Element.prototype.scrollIntoView = vi.fn();
  global.fetch = vi.fn().mockResolvedValue(
    streamResponse([
      { type: "text", content: "Default response." },
      { type: "sources", sources: [] },
      { type: "done" },
    ]),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Helper: submit a query and wait for stream to process
// ---------------------------------------------------------------------------

async function submitQuery(query: string) {
  await act(async () => {
    activeHandler?.(query);
  });

  await waitFor(() => {
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/chat",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining(query),
      }),
    );
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("SucheClient — Empty State", () => {
  it("does not render its own search bar (the global composer owns it)", () => {
    render(<SucheClient {...defaultProps} />);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("marks Live as Premium for free families", () => {
    render(<SucheClient {...defaultProps} />);
    expect(
      screen.getByRole("button", {
        name: "Live mit Ordilo, Premium-Feature",
      }),
    ).toBeDefined();
  });

  it("starts the paid Live mode from the conversation header", async () => {
    mockStartLive.mockImplementationOnce(() => {
      mockLiveStatus = "connecting";
    });
    render(<SucheClient {...defaultProps} liveConversationPremium />);
    fireEvent.click(
      screen.getByRole("button", { name: "Live mit Ordilo sprechen" }),
    );
    // The consent gate (Apple 5.1.2(i)) resolves before the session starts.
    await waitFor(() => expect(mockStartLive).toHaveBeenCalledOnce());
    expect(composerBusy).toBe(true);
  });

  it("speaks the completed Live answer when the stream cuts after answer_ready", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Der Vertrag läuft bis 2027." },
        { type: "answer_ready" },
        // The connection drops before the final done event.
      ]),
    );
    render(<SucheClient {...defaultProps} liveConversationPremium />);

    let spoken: string | null | undefined;
    await act(async () => {
      spoken = await liveOnTurn?.("Wann endet der Vertrag?");
    });

    expect(spoken).toBe("Der Vertrag läuft bis 2027.");
    // The first complete answer mounts the lazy ChatMarkdown renderer.
    // Wait for that import separately from the rendered-text assertion.
    await act(async () => { await vi.dynamicImportSettled(); });
    await waitFor(() => {
      expect(
        screen.getByText("Der Vertrag läuft bis 2027."),
      ).toBeInTheDocument();
    });
  });

  it("disables the global composer for the whole Live session", async () => {
    const view = render(<SucheClient {...defaultProps} liveConversationPremium />);
    expect(composerBusy).toBe(false);

    mockLiveStatus = "listening";
    view.rerender(<SucheClient {...defaultProps} liveConversationPremium />);

    await waitFor(() => expect(composerBusy).toBe(true));
  });

  it("shows three personal example queries in the empty state", () => {
    render(<SucheClient {...defaultProps} />);
    expect(
      screen.getByText("Was muss ich bei „Stromrechnung Juli“ beachten?"),
    ).toBeDefined();
    expect(
      screen.getByText("Was steht für Emma als Nächstes an?"),
    ).toBeDefined();
    expect(
      screen.getByText("Was ist diese Woche für uns wichtig?"),
    ).toBeDefined();
    expect(screen.getAllByTestId("example-query")).toHaveLength(3);
  });

  it("shows a warm German welcome heading in the empty state", () => {
    render(<SucheClient {...defaultProps} />);
    const heading = screen.getByRole("heading");
    expect(heading.textContent).toMatch(/finden|suchen|frage|helfen|ordilo/i);
  });

  it("groups chat history and the new-chat action in one toolbar", () => {
    render(<SucheClient {...defaultProps} />);
    const history = screen.getByTestId("chat-history-toggle");
    const newChat = screen.getByTestId("new-chat-button");
    expect(history.parentElement).toBe(newChat.parentElement);
    expect(newChat.textContent).toContain("Neuer Chat");
  });
});

describe("SucheClient — Chat Interaction (Streaming)", () => {
  it("sends a UUID operation ID with every chat request", async () => {
    render(<SucheClient {...defaultProps} />);
    await submitQuery("Welche Frist gilt?");
    const init = vi.mocked(global.fetch).mock.calls[0]?.[1] as RequestInit;
    const body = JSON.parse(String(init.body)) as { operation_id?: string };
    expect(body.operation_id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it("shows the AI answer after stream completes", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Hier ist" },
        { type: "text", content: " deine Antwort." },
        { type: "sources", sources: [src("doc-1", "Stromrechnung")] },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Finde Rechnung");

    await waitFor(() => {
      expect(screen.getByText("Hier ist deine Antwort.")).toBeDefined();
    });
  });

  it("shows source cards after stream completes with sources", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Antwort mit Quellen." },
        {
          type: "sources",
          sources: [
            src("doc-1", "Stromrechnung Juli", 0.85),
            src("doc-2", "Kita-Brief", 0.72),
          ],
        },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Zeig Dokumente");

    await waitFor(() => {
      expect(screen.getByText("Stromrechnung Juli")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("show-more-sources"));
    expect(screen.getByText("Kita-Brief")).toBeDefined();
  });

  it("does not show source cards when sources is empty", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Ich finde dazu kein Dokument." },
        { type: "sources", sources: [] },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Nichtexistent");

    await waitFor(() => {
      expect(
        screen.getByText("Ich finde dazu kein Dokument."),
      ).toBeDefined();
    });
    expect(screen.queryAllByTestId("source-card")).toHaveLength(0);
  });

  it("shows loading indicator while awaiting stream", async () => {
    global.fetch = vi.fn().mockReturnValue(pendingResponse());

    render(<SucheClient {...defaultProps} />);

    act(() => {
      activeHandler?.("Test");
    });

    await waitFor(() => {
      expect(screen.getByTestId("processing-checklist")).toBeDefined();
    });
  });

  it("hides loading indicator when stream text arrives", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Antwort." },
        { type: "sources", sources: [src("doc-1", "Test")] },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Test");

    await waitFor(() => {
      expect(screen.queryByTestId("processing-checklist")).toBeNull();
    });
  });

  it("shows user message and AI answer after exchange", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Du hast 2 offene Aufgaben." },
        { type: "sources", sources: [] },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Was muss ich erledigen?");

    await waitFor(() => {
      expect(screen.getByText("Was muss ich erledigen?")).toBeDefined();
      expect(
        screen.getByText("Du hast 2 offene Aufgaben."),
      ).toBeDefined();
    });
  });

  it("turns a confirmation request into an action card and executes only after its button is tapped", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        streamResponse([
          {
            type: "confirmation_request",
            action_id: "proposal-add-task-1",
            tool_name: "add_task",
            action_args: {
              title: "Anmeldung abschicken",
              due_date: "2026-08-15",
            },
          },
          { type: "text", content: "Ich habe die Aufgabe vorbereitet." },
          { type: "done" },
        ]),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            result: { success: true, task_id: "task-1" },
          }),
          { status: 200 },
        ),
      );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Erinnere mich an die Anmeldung");

    expect(await screen.findByTestId("ordilo-action-card")).toBeDefined();
    expect(global.fetch).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("action-card-confirm"));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenLastCalledWith(
        "/api/chat/actions",
        expect.objectContaining({
          method: "POST",
          body: expect.stringContaining('"action_id":"proposal-add-task-1"'),
        }),
      );
    });
    expect(await screen.findByText("Übernommen")).toBeDefined();
  });

  it("shows the complete note text in a streamed note proposal", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        {
          type: "confirmation_request",
          action_id: "proposal-create-note-1",
          tool_name: "create_note",
          action_args: {
            title: "Audi BKK – Emma Erb",
            content: "Versicherungsnummer Emma Erb: X123456789",
          },
        },
        { type: "text", content: "Ich habe die Notiz vorbereitet." },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Speichere Emmas Versicherungsnummer");

    expect(
      await screen.findByText("Versicherungsnummer Emma Erb: X123456789"),
    ).toBeDefined();
    expect(screen.getByTestId("action-card-confirm")).toBeDefined();
  });

  it("keeps all streamed note changes instead of replacing the first card", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        {
          type: "confirmation_request",
          action_id: "proposal-update-emma",
          tool_name: "update_note",
          action_args: {
            document_id: "note-emma",
            append_content: "Versicherungsnummer Emma Erb: X123456789",
          },
          note_title: "Audi BKK – Emma Erb",
        },
        {
          type: "confirmation_request",
          action_id: "proposal-update-hanna",
          tool_name: "update_note",
          action_args: {
            document_id: "note-hanna",
            append_content: "Versicherungsnummer Hanna Erb: Y987654321",
          },
          note_title: "Audi BKK – Hanna Erb",
        },
        {
          type: "text",
          content:
            "Ich habe für beide Notizen je eine Änderung vorbereitet.",
        },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Ergänze beide Audi-BKK-Notizen");

    expect(await screen.findByText("Audi BKK – Emma Erb")).toBeDefined();
    expect(screen.getByText("Audi BKK – Hanna Erb")).toBeDefined();
    expect(screen.getAllByTestId("ordilo-action-card")).toHaveLength(2);
    expect(screen.getAllByTestId("action-card-confirm")).toHaveLength(2);
  });

  it("shows a German error message when the chat API returns non-ok", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([{ type: "error", error: "API error", code: "FAIL" }], false),
    );

    render(<SucheClient {...defaultProps} />);

    act(() => {
      activeHandler?.("Fehler Test");
    });

    await waitFor(() => {
      expect(
        screen.getByText(/Da ist was schiefgegangen/i),
      ).toBeDefined();
    });
  });

  it("shows error message on network failure (fetch rejects)", async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error("Network error"));

    render(<SucheClient {...defaultProps} />);

    act(() => {
      activeHandler?.("Netzwerk Test");
    });

    await waitFor(() => {
      expect(
        screen.getByText(/Da ist was schiefgegangen/i),
      ).toBeDefined();
    });
  });

  it("preserves the operation ID when retrying a failed request", async () => {
    global.fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce(
        streamResponse([
          { type: "text", content: "Jetzt klappt es." },
          { type: "done" },
        ]),
      );

    render(<SucheClient {...defaultProps} />);
    act(() => {
      activeHandler?.("Nochmal dieselbe Frage");
    });
    await screen.findByText(/Da ist was schiefgegangen/i);
    fireEvent.click(screen.getByRole("button", { name: "Frage erneut stellen" }));
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));

    const operationIds = vi
      .mocked(global.fetch)
      .mock.calls.map(([, init]) => {
        const body = JSON.parse(String(init?.body)) as {
          operation_id: string;
        };
        return body.operation_id;
      });
    expect(operationIds[1]).toBe(operationIds[0]);
    expect(screen.getAllByText("Nochmal dieselbe Frage")).toHaveLength(1);
    expect(JSON.parse(String(vi.mocked(global.fetch).mock.calls[1][1]?.body)).history).toEqual([]);
  });
});

describe("SucheClient — Quoting a message", () => {
  it("shows a quote preview above the composer after tapping quote on an answer", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Die Frist ist der 12. Juli." },
        { type: "sources", sources: [] },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Wann ist die Frist?");
    await waitFor(() => {
      expect(screen.getByText("Die Frist ist der 12. Juli.")).toBeDefined();
    });

    fireEvent.click(screen.getByTestId("feedback-quote"));

    const preview = screen.getByTestId("quoted-message-preview");
    expect(within(preview).getByText("Die Frist ist der 12. Juli.")).toBeDefined();
  });

  it("clears the quote preview when its remove button is clicked", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Die Frist ist der 12. Juli." },
        { type: "sources", sources: [] },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Wann ist die Frist?");
    await waitFor(() => screen.getByTestId("feedback-quote"));
    fireEvent.click(screen.getByTestId("feedback-quote"));
    expect(screen.getByTestId("quoted-message-preview")).toBeDefined();

    fireEvent.click(screen.getByTestId("quoted-message-clear"));
    expect(screen.queryByTestId("quoted-message-preview")).toBeNull();
  });

  it("sends the quoted excerpt to the API and clears the preview after the next message", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Die Frist ist der 12. Juli." },
        { type: "sources", sources: [] },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Wann ist die Frist?");
    await waitFor(() => screen.getByTestId("feedback-quote"));
    fireEvent.click(screen.getByTestId("feedback-quote"));

    await act(async () => {
      activeHandler?.("Und für Hanna auch?");
    });

    await waitFor(() => {
      expect(global.fetch).toHaveBeenLastCalledWith(
        "/api/chat",
        expect.objectContaining({
          body: expect.stringContaining("Die Frist ist der 12. Juli."),
        }),
      );
    });
    expect(screen.queryByTestId("quoted-message-preview")).toBeNull();
  });

  it("shows the quoted excerpt above the new user message it was attached to", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Die Frist ist der 12. Juli." },
        { type: "sources", sources: [] },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Wann ist die Frist?");
    await waitFor(() => screen.getByTestId("feedback-quote"));
    fireEvent.click(screen.getByTestId("feedback-quote"));

    await act(async () => {
      activeHandler?.("Und für Hanna auch?");
    });

    await waitFor(() => {
      expect(screen.getByTestId("message-quoted-text").textContent).toBe(
        "Die Frist ist der 12. Juli.",
      );
    });
  });
});

describe("SucheClient — Filter Chips", () => {
  it("does not render filter chips before any results exist", () => {
    render(<SucheClient {...defaultProps} />);
    expect(screen.queryByTestId("filter-chips")).toBeNull();
  });

  it("renders person filter chips derived from the current result set", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Antwort." },
        {
          type: "sources",
          sources: [
            src("doc-1", "Stromrechnung Juli"),
            src("doc-2", "Kita-Brief für Emma", 0.7),
            src("doc-3", "Arztbrief Hanna", 0.6),
          ],
        },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Alle");

    await waitFor(() => {
      expect(screen.getByTestId("filter-chips")).toBeDefined();
    });
    expect(screen.getByRole("button", { name: /^Emma$/ })).toBeDefined();
    expect(screen.getByRole("button", { name: /^Hanna$/ })).toBeDefined();
    expect(
      screen.queryByRole("button", { name: /^Christian$/ }),
    ).toBeNull();
  });

  it("renders category filter chips derived from the current result set", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Antwort." },
        {
          type: "sources",
          sources: [
            src("doc-1", "Stromrechnung Juli"),
            src("doc-2", "Kita-Brief für Emma", 0.7),
            src("doc-3", "Arztbrief Hanna", 0.6),
          ],
        },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Alle");

    await waitFor(() => {
      expect(screen.getByText("Rechnungen")).toBeDefined();
      expect(screen.getByText("Schule")).toBeDefined();
      expect(screen.getByText("Gesundheit")).toBeDefined();
    });
  });

  it("renders document type filter chips in German", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Antwort." },
        {
          type: "sources",
          sources: [
            src("doc-1", "Stromrechnung Juli"),
            src("doc-2", "Kita-Brief für Emma", 0.7),
            src("doc-3", "Arztbrief Hanna", 0.6),
          ],
        },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Alle");

    await waitFor(() => {
      expect(screen.getByText("Rechnung")).toBeDefined();
      expect(screen.getByText("Brief")).toBeDefined();
      expect(screen.getByText("Arztbrief")).toBeDefined();
    });
  });

  it("filters source cards by person when a person chip is activated", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Antwort." },
        {
          type: "sources",
          sources: [
            src("doc-1", "Stromrechnung Juli"),
            src("doc-2", "Kita-Brief für Emma", 0.7),
            src("doc-3", "Arztbrief Hanna", 0.6),
          ],
        },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Alle");

    await waitFor(() => expect(screen.getByText("Stromrechnung Juli")).toBeDefined());
    fireEvent.click(screen.getByTestId("show-more-sources"));
    expect(screen.getAllByTestId("source-card")).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: /^Hanna$/ }));
    await waitFor(() => {
      expect(screen.getAllByTestId("source-card")).toHaveLength(1);
      expect(screen.getByText("Arztbrief Hanna")).toBeDefined();
    });
  });

  it("can clear a filter chip by clicking it again", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Antwort." },
        {
          type: "sources",
          sources: [
            src("doc-1", "Stromrechnung Juli"),
            src("doc-3", "Arztbrief Hanna", 0.6),
          ],
        },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Test");

    await waitFor(() => expect(screen.getByText("Stromrechnung Juli")).toBeDefined());
    fireEvent.click(screen.getByTestId("show-more-sources"));
    expect(screen.getAllByTestId("source-card")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: /^Hanna$/ }));
    await waitFor(() =>
      expect(screen.getAllByTestId("source-card")).toHaveLength(1),
    );
    fireEvent.click(screen.getByRole("button", { name: /^Hanna$/ }));
    await waitFor(() => expect(screen.getByTestId("show-more-sources")).toBeDefined());
    fireEvent.click(screen.getByTestId("show-more-sources"));
    expect(screen.getAllByTestId("source-card")).toHaveLength(2);
  });

  it("does not render empty filter chips when result documents have no category", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Antwort." },
        {
          type: "sources",
          sources: [src("doc-nocat", "Ohne Kategorie", 0.5)],
        },
        { type: "done" },
      ]),
    );

    render(
      <SucheClient
        {...defaultProps}
        documents={[
          {
            id: "doc-nocat",
            title: "Ohne Kategorie",
            category: null,
            document_type: "other",
            persons: [],
          },
        ]}
        members={[{ id: "m1", name: "Emma" }]}
      />,
    );
    await submitQuery("Test");

    await waitFor(() => {
      expect(screen.getByTestId("filter-chips")).toBeDefined();
    });
    expect(screen.getByTestId("filter-chips").parentElement).toBe(
      screen.getByTestId("new-chat-button").parentElement,
    );
    expect(screen.getByText("Sonstiges")).toBeDefined();
    const filterChipsContainer = screen.getByTestId("filter-chips");
    const chipButtons = within(filterChipsContainer).getAllByRole("button");
    for (const btn of chipButtons) {
      expect(btn.textContent?.trim().length).toBeGreaterThan(0);
    }
    expect(
      screen.queryByRole("button", { name: /^Emma$/ }),
    ).toBeNull();
  });
});

describe("SucheClient — Result-Aware Filter Chips (VAL-SEARCH-032)", () => {
  it("person chips only list members appearing in the current result set", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Antwort." },
        { type: "sources", sources: [src("doc-3", "Arztbrief Hanna", 0.6)] },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Hanna");

    await waitFor(() => {
      expect(screen.getByTestId("filter-chips")).toBeDefined();
    });
    expect(screen.getByRole("button", { name: /^Hanna$/ })).toBeDefined();
    expect(screen.queryByRole("button", { name: /^Emma$/ })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /^Christian$/ }),
    ).toBeNull();
  });

  it("category/type chips only reflect values present in the current result set", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Antwort." },
        { type: "sources", sources: [src("doc-1", "Stromrechnung Juli", 0.8)] },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Rechnung");

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /^Rechnungen$/ }),
      ).toBeDefined();
      expect(
        screen.getByRole("button", { name: /^Rechnung$/ }),
      ).toBeDefined();
    });
    expect(
      screen.queryByRole("button", { name: /^Schule$/ }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: /^Gesundheit$/ }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /^Brief$/ })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /^Arztbrief$/ }),
    ).toBeNull();
  });
});

describe("SucheClient — No Internal Terminology", () => {
  it("does not expose 'Knowledge Graph' in the UI", () => {
    const { container } = render(<SucheClient {...defaultProps} />);
    expect(container.textContent).not.toContain("Knowledge Graph");
  });

  it("does not expose 'pgvector' in the UI", () => {
    const { container } = render(<SucheClient {...defaultProps} />);
    expect(container.textContent).not.toContain("pgvector");
  });

  it("does not expose 'embedding' in the UI", () => {
    const { container } = render(<SucheClient {...defaultProps} />);
    expect(container.textContent?.toLowerCase()).not.toContain("embedding");
  });
});

describe("SucheClient — Source Card Opening", () => {
  it("opens the shared document sheet when a source card is clicked", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      streamResponse([
        { type: "text", content: "Antwort." },
        { type: "sources", sources: [src("doc-1", "Stromrechnung", 0.8)] },
        { type: "done" },
      ]),
    );

    render(<SucheClient {...defaultProps} />);
    await submitQuery("Test");

    await waitFor(() => {
      expect(screen.getByText("Stromrechnung")).toBeDefined();
    });
    fireEvent.click(screen.getByTestId("source-card"));
    expect(mockOpenDocument).toHaveBeenCalledWith("doc-1");
  });
});

describe("SucheClient — Chat History Accessibility", () => {
  const conversations = [
    {
      id: "c1",
      title: "Alter Chat",
      updated_at: new Date().toISOString(),
    },
  ];

  function renderWithHistory() {
    render(<SucheClient {...defaultProps} conversations={conversations} />);
    fireEvent.click(screen.getByTestId("chat-history-toggle"));
    return screen.getByTestId("chat-list-item-c1");
  }

  it("exposes chat history entries as focusable buttons", () => {
    const item = renderWithHistory();
    expect(item.getAttribute("role")).toBe("button");
    expect(item.getAttribute("tabindex")).toBe("0");
    expect(
      screen.getByRole("button", { name: /Alter Chat.*öffnen/ }),
    ).toBe(item);
  });

  it("selects a chat with Enter from the keyboard", () => {
    const item = renderWithHistory();
    fireEvent.keyDown(item, { key: "Enter" });
    expect(mockPush).toHaveBeenCalledWith("/suche?chat=c1");
  });

  it("selects a chat with Space from the keyboard", () => {
    const item = renderWithHistory();
    fireEvent.keyDown(item, { key: " " });
    expect(mockPush).toHaveBeenCalledWith("/suche?chat=c1");
  });

  it("does not select the chat when the nested delete button is activated", async () => {
    const item = renderWithHistory();
    const deleteButton = within(item).getByRole("button", {
      name: "Chat löschen",
    });

    // Keys pressed on the nested button bubble to the row — they must not
    // be mistaken for a row activation.
    fireEvent.keyDown(deleteButton, { key: "Enter" });
    expect(mockPush).not.toHaveBeenCalled();

    // Clicking delete removes the conversation without opening it.
    fireEvent.click(deleteButton);
    expect(mockPush).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/conversations/c1",
        expect.objectContaining({ method: "DELETE" }),
      );
    });
  });

  it("opens the chat history dropdown immediately when initialShowHistory is set (deep link)", () => {
    render(
      <SucheClient
        {...defaultProps}
        conversations={conversations}
        initialShowHistory
      />,
    );
    expect(screen.getByTestId("chat-list-dropdown")).toBeDefined();
    expect(screen.getByTestId("chat-list-item-c1")).toBeDefined();
  });

  it("does not open the chat history dropdown by default", () => {
    render(<SucheClient {...defaultProps} conversations={conversations} />);
    expect(screen.queryByTestId("chat-list-dropdown")).toBeNull();
  });
});

describe("Conversation boundaries", () => {
  function delayedResponse() {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(c) { controller = c; },
    });
    global.fetch = vi.fn().mockResolvedValueOnce(new Response(stream))
      .mockResolvedValueOnce(streamResponse([{ type: "text", content: "Ok." }, { type: "done" }]));
    return async (...events: unknown[]) => act(async () => {
      for (const event of events) {
        controller.enqueue(new TextEncoder().encode(JSON.stringify(event) + "\n"));
      }
      if (!events.length) controller.close();
    });
  }

  it("retires the stop button while the completed answer is saved", async () => {
    const emit = delayedResponse();
    render(<SucheClient {...defaultProps} />);
    await submitQuery("Hallo");
    await emit({ type: "text", content: "Guten Tag." }, { type: "answer_ready" });
    expect(screen.queryByText("Antwort stoppen")).toBeNull();
    expect(screen.getByText(/Wird gespeichert/)).toBeDefined();
    await emit({ type: "done" });
    await emit();
    expect(composerBusy).toBe(false);
  });

  it("ignores a late conversation id and releases the new chat immediately", async () => {
    const emit = delayedResponse();
    render(<SucheClient {...defaultProps} />);
    await submitQuery("Alt");
    const request = vi.mocked(global.fetch).mock.calls[0][1]!;
    fireEvent.click(screen.getByTestId("new-chat-button"));
    expect(request.signal?.aborted).toBe(true);
    expect(composerBusy).toBe(false);
    await emit({ type: "conversation", conversation_id: "stale" }, { type: "done" });
    await emit();
    await submitQuery("Neu");
    expect(JSON.parse(String(vi.mocked(global.fetch).mock.calls[1][1]?.body))).toMatchObject({ history: [] });
    expect(vi.mocked(global.fetch).mock.calls[1][1]?.body).not.toContain("stale");
  });
});
