import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock the OpenAI module. The Responses API create method is controlled per
// test through `mockCreate`.
const mockCreate = vi.fn();
vi.mock("openai", () => {
  // Reproduce a minimal APIError shape for testing error handling.
  class MockAPIError extends Error {
    status?: number;
    constructor(message: string, status?: number) {
      super(message);
      this.name = "APIError";
      this.status = status;
    }
  }
  // Mock OpenAI class — must be a class so `new` works.
  // APIError is a static property on the real OpenAI class, so we add it
  // here for the `instanceof OpenAI.APIError` check in chat.ts.
  class MockOpenAI {
    static APIError = MockAPIError;
    responses: { create: typeof mockCreate };
    constructor(_config: { apiKey: string }) {
      void _config;
      this.responses = {
        create: mockCreate,
      };
    }
  }
  return {
    default: MockOpenAI,
    APIError: MockAPIError,
  };
});

import {
  asksSeveralThings,
  combineSearchResults,
  buildAgenticSystemPrompt,
  filterByRelevanceThreshold,
  plainVoiceText,
  streamAgenticAnswer,
  unsupportedAnswerNumbers,
  ChatError,
} from "@/lib/ai/chat";
import {
  FAIL_CLOSED_CITATION,
  FAIL_CLOSED_HEDGING,
  containsHedgingLanguage,
  type ChatSource,
} from "@/lib/schemas/chat";
import { RELEVANCE_THRESHOLD } from "@/lib/ai/search";
import type { SearchResult } from "@/lib/schemas/search";
import type { ToolContext } from "@/lib/ai/tools";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function setApiKey(key: string = "test-openai-key") {
  process.env.OPENAI_API_KEY = key;
}

function clearApiKey() {
  delete process.env.OPENAI_API_KEY;
}

function makeSemanticResult(
  docId: string,
  title: string,
  chunkText: string,
  score: number,
): SearchResult {
  return {
    document_id: docId,
    title,
    chunk_text: chunkText,
    score,
    source: "semantic",
  };
}

function makeGraphPersonResult(
  docId: string,
  title: string,
  personName: string,
  score: number,
): SearchResult {
  return {
    document_id: docId,
    title,
    chunk_text: `Person: ${personName}`,
    score,
    source: "graph:person",
  };
}

function makeGraphTaskResult(
  docId: string,
  title: string,
  taskTitle: string,
  score: number,
): SearchResult {
  return {
    document_id: docId,
    title,
    chunk_text: `Aufgabe: ${taskTitle}`,
    score,
    source: "graph:task",
  };
}

function mockResponse(content: string): { output_text: string } {
  return {
    output_text: content,
  };
}

// --- Fake Responses API streaming responses (for streamAgenticAnswer tests) -----

type FakeStreamChunk =
  | { content: string }
  | {
      toolCall: {
        index: number;
        id?: string;
        name?: string;
        argumentsChunk?: string;
      };
    };

/**
 * Build a fake async-iterable Responses API stream from a simple chunk
 * description, including the completed response that carries tool calls.
 */
function fakeOpenAIStream(chunks: FakeStreamChunk[]) {
  async function* generator() {
    const toolCalls = new Map<
      number,
      { call_id: string; name: string; arguments: string }
    >();

    for (const chunk of chunks) {
      if ("content" in chunk) {
        yield { type: "response.output_text.delta", delta: chunk.content };
      } else {
        const { index, id, name, argumentsChunk } = chunk.toolCall;
        const existing = toolCalls.get(index) ?? {
          call_id: id ?? `call_${index}`,
          name: "",
          arguments: "",
        };
        if (id) existing.call_id = id;
        if (name) existing.name += name;
        if (argumentsChunk) existing.arguments += argumentsChunk;
        toolCalls.set(index, existing);
      }
    }

    yield {
      type: "response.completed",
      response: {
        output: [...toolCalls.entries()]
          .sort(([left], [right]) => left - right)
          .map(([, toolCall]) => ({
            type: "function_call",
            ...toolCall,
          })),
      },
    };
  }
  return generator();
}

/**
 * Variant of fakeOpenAIStream that throws after yielding the given
 * chunks — simulates a dropped OpenAI connection mid-answer.
 */
function fakeOpenAIStreamThenThrow(chunks: FakeStreamChunk[], error: Error) {
  async function* generator() {
    yield* fakeOpenAIStream(chunks);
    throw error;
  }
  return generator();
}

/** Consume a ReadableStream<Uint8Array> of NDJSON lines into parsed objects. */
async function readNdjsonStream(
  stream: ReadableStream<Uint8Array>,
): Promise<Record<string, unknown>[]> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const lines: Record<string, unknown>[] = [];

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
  }

  for (const line of buffer.split("\n")) {
    if (line.trim()) lines.push(JSON.parse(line));
  }
  return lines;
}

function makeToolContext(
  sources: ChatSource[] = [],
  /** Ciphertext the mocked `documents.secret` lookup should return. */
  secret: string | null = null,
  /** Type the mocked `documents.document_type` lookup should return. */
  documentType: string | null = null,
  /** Body the mocked `documents.ocr_text` lookup should return. */
  ocrText: string | null = null,
): ToolContext {
  // Minimal mock that supports loadFamilyContext queries.
  // Each .from() call returns a chainable builder that resolves to empty data.
  const chainable = {
    select: () => chainable,
    eq: () => chainable,
    order: () => chainable, range: () => chainable,
    limit: () => chainable,
    in: () => chainable,
    maybeSingle: () =>
      Promise.resolve({
        data:
          secret || documentType || ocrText
            ? { secret, document_type: documentType, ocr_text: ocrText }
            : null,
        error: null,
      }),
    then: (resolve: (v: { data: unknown[]; error: null; count: number }) => void) =>
      Promise.resolve({ data: [], error: null, count: 0 }).then(resolve),
  };
  return {
    client: {
      from: () => chainable,
    } as unknown as ToolContext["client"],
    familyId: "660e8400-e29b-41d4-a716-446655440001",
    sources,
    speakerName: null,
  };
}

function makeNamedMemberDocumentContext(extraTitles: string[] = []): ToolContext {
  const documents = [
    {
      id: "doc-emma-1",
      title: "Kita-Brief",
      document_type: "letter",
      category: "Kita",
      created_at: "2026-08-01T10:00:00Z",
      confirmed_at: "2026-08-02T10:00:00Z",
    },
    {
      id: "doc-emma-2",
      title: "Schulzeugnis",
      document_type: "school",
      category: "Schule",
      created_at: "2026-07-01T10:00:00Z",
      confirmed_at: "2026-07-02T10:00:00Z",
    },
    ...extraTitles.map((title, index) => ({
      id: `doc-emma-extra-${index + 1}`,
      title,
      document_type: "letter",
      category: "Schule",
      created_at: `2026-06-${String(10 + index).padStart(2, "0")}T10:00:00Z`,
      confirmed_at: `2026-06-${String(10 + index).padStart(2, "0")}T10:00:00Z`,
    })),
  ];

  const builder = (result: { data: unknown; error: null; count?: number }) => {
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "eq", "order", "range", "limit", "ilike", "in"]) {
      chain[method] = vi.fn().mockReturnValue(chain);
    }
    chain.then = (resolve: (value: unknown) => void) =>
      Promise.resolve(result).then(resolve);
    return chain;
  };

  return {
    client: {
      from: (table: string) => {
        if (table === "family_members") {
          return builder({
            data: [{ name: "Emma", role: "Kind" }],
            error: null,
          });
        }
        if (table === "extracted_entities") {
          return builder({
            data: documents.map((document) => ({
              document_id: document.id,
              normalized_value: "emma",
            })),
            error: null,
          });
        }
        if (table === "tasks") {
          return builder({ data: [], error: null });
        }
        return builder({ data: documents, error: null, count: documents.length });
      },
    } as unknown as ToolContext["client"],
    familyId: "660e8400-e29b-41d4-a716-446655440001",
    sources: [],
    speakerName: null,
  };
}

// ---------------------------------------------------------------------------
// filterByRelevanceThreshold
// ---------------------------------------------------------------------------

describe("filterByRelevanceThreshold", () => {
  it("keeps semantic results at or above the threshold", () => {
    const results = [
      makeSemanticResult("doc-1", "Brief", "Inhalt", RELEVANCE_THRESHOLD),
      makeSemanticResult("doc-2", "Brief 2", "Inhalt 2", 0.9),
    ];
    const filtered = filterByRelevanceThreshold(results);
    expect(filtered).toHaveLength(2);
  });

  it("drops semantic results below the threshold", () => {
    const results = [
      makeSemanticResult("doc-1", "Brief", "Inhalt", 0.1),
      makeSemanticResult("doc-2", "Brief 2", "Inhalt 2", 0.05),
    ];
    const filtered = filterByRelevanceThreshold(results);
    expect(filtered).toEqual([]);
  });

  it("returns empty when all semantic results are below the threshold", () => {
    const results = [
      makeSemanticResult("doc-1", "Brief", "Inhalt", 0.05),
      makeSemanticResult("doc-2", "Brief 2", "Inhalt 2", 0.1),
    ];
    const filtered = filterByRelevanceThreshold(results);
    expect(filtered).toEqual([]);
  });

  it("keeps above-threshold results and drops below-threshold results in a mixed set", () => {
    const results = [
      makeSemanticResult("doc-1", "Relevant", "Wichtiger Inhalt", 0.85),
      makeSemanticResult("doc-2", "Irrelevant", "Zufälliger Text", 0.1),
      makeSemanticResult("doc-3", "Also Relevant", "Passender Inhalt", 0.5),
    ];
    const filtered = filterByRelevanceThreshold(results);
    expect(filtered).toHaveLength(2);
    const docIds = filtered.map((r) => r.document_id);
    expect(docIds).toContain("doc-1");
    expect(docIds).toContain("doc-3");
    expect(docIds).not.toContain("doc-2");
  });

  it("returns empty for an empty input array", () => {
    expect(filterByRelevanceThreshold([])).toEqual([]);
  });

  it("uses a threshold value (0.2) calibrated for small family corpora", () => {
    // The threshold is set low (0.2) because a family has 20–100 documents,
    // so even marginal semantic matches are likely relevant. Larger corpora
    // would need 0.3+ to suppress noise.
    expect(RELEVANCE_THRESHOLD).toBe(0.2);
  });
});

// ---------------------------------------------------------------------------
// combineSearchResults
// ---------------------------------------------------------------------------

describe("combineSearchResults", () => {
  it("returns empty array when both inputs are empty", () => {
    expect(combineSearchResults([], [])).toEqual([]);
  });

  it("returns semantic results when graph results are empty", () => {
    const semantic = [
      makeSemanticResult("doc-1", "Stromrechnung", "Betrag: 45 EUR", 0.85),
    ];
    const result = combineSearchResults(semantic, []);
    expect(result).toHaveLength(1);
    expect(result[0].document_id).toBe("doc-1");
    expect(result[0].excerpt).toBe("Betrag: 45 EUR");
    expect(result[0].score).toBe(0.85);
  });

  it("returns graph results when semantic results are empty", () => {
    const graph = [
      makeGraphPersonResult("doc-1", "Kita-Brief", "Emma", 0.9),
    ];
    const result = combineSearchResults([], graph);
    expect(result).toHaveLength(1);
    expect(result[0].document_id).toBe("doc-1");
    expect(result[0].excerpt).toBe("Person: Emma");
  });

  it("deduplicates by document_id when both searches find the same document", () => {
    const semantic = [
      makeSemanticResult("doc-1", "Kita-Brief", "Einschulung Emma", 0.85),
    ];
    const graph = [
      makeGraphPersonResult("doc-1", "Kita-Brief", "Emma", 0.95),
    ];
    const result = combineSearchResults(semantic, graph);

    expect(result).toHaveLength(1);
    expect(result[0].document_id).toBe("doc-1");
    // Should prefer the semantic excerpt (document content) over graph metadata
    expect(result[0].excerpt).toBe("Einschulung Emma");
    // Should take the max score
    expect(result[0].score).toBe(0.95);
  });

  it("prefers content chunks over synthetic questions for the excerpt", () => {
    // A synthetic question scores highest (0.9), but the content chunk (0.7)
    // has the actual answer. The excerpt should be the content, not the question.
    const semantic = [
      makeSemanticResult("doc-1", "Fluginfo", "Um wieviel Uhr war Fluginfo?", 0.9),
      makeSemanticResult("doc-1", "Fluginfo", "# Flug-Info\n\n19:25\n\nGeplant\n\n20:55\n\nTerminal 1", 0.7),
    ];
    const result = combineSearchResults(semantic, []);
    expect(result).toHaveLength(1);
    expect(result[0].excerpt).toContain("19:25");
    expect(result[0].excerpt).not.toContain("Um wieviel Uhr");
    // Score should still be the highest (from the question)
    expect(result[0].score).toBe(0.9);
  });

  it("falls back to question excerpt when no content chunk exists", () => {
    const semantic = [
      makeSemanticResult("doc-1", "Fluginfo", "Um wieviel Uhr war Fluginfo?", 0.9),
    ];
    const result = combineSearchResults(semantic, []);
    expect(result).toHaveLength(1);
    expect(result[0].excerpt).toBe("Um wieviel Uhr war Fluginfo?");
  });

  it("includes documents from both semantic and graph results", () => {
    const semantic = [
      makeSemanticResult("doc-1", "Stromrechnung", "Betrag: 45 EUR", 0.8),
    ];
    const graph = [
      makeGraphPersonResult("doc-2", "Kita-Brief", "Emma", 0.9),
    ];
    const result = combineSearchResults(semantic, graph);

    expect(result).toHaveLength(2);
    const docIds = result.map((s) => s.document_id);
    expect(docIds).toContain("doc-1");
    expect(docIds).toContain("doc-2");
  });

  it("sorts results by score descending", () => {
    const semantic = [
      makeSemanticResult("doc-1", "A", "text a", 0.5),
      makeSemanticResult("doc-2", "B", "text b", 0.9),
      makeSemanticResult("doc-3", "C", "text c", 0.7),
    ];
    const result = combineSearchResults(semantic, []);

    expect(result[0].score).toBe(0.9);
    expect(result[1].score).toBe(0.7);
    expect(result[2].score).toBe(0.5);
  });

  it("prefers semantic excerpt even when graph score is higher", () => {
    const semantic = [
      makeSemanticResult("doc-1", "Brief", "Wichtiger Inhalt", 0.7),
    ];
    const graph = [
      makeGraphPersonResult("doc-1", "Brief", "Emma", 0.95),
      makeGraphTaskResult("doc-1", "Brief", "Frist abgeben", 0.9),
    ];
    const result = combineSearchResults(semantic, graph);

    expect(result).toHaveLength(1);
    expect(result[0].excerpt).toBe("Wichtiger Inhalt");
    expect(result[0].score).toBe(0.95);
  });

  it("preserves a hybrid fact excerpt when graph metadata scores higher", () => {
    const content = [
      {
        ...makeSemanticResult(
          "doc-1",
          "Deutschlandticket",
          "Gültig bis: 31. August 2027",
          0.9,
        ),
        source: "hybrid" as const,
      },
    ];
    const graph = [
      makeGraphPersonResult("doc-1", "Deutschlandticket", "Hanna", 0.95),
    ];

    const result = combineSearchResults(content, graph);

    expect(result[0].excerpt).toBe("Gültig bis: 31. August 2027");
    expect(result[0].score).toBe(0.95);
    expect(result[0].origin).toBe("semantic");
  });

  it("uses graph excerpt when no semantic result exists for the document", () => {
    const graph = [
      makeGraphPersonResult("doc-1", "Brief", "Hanna", 0.85),
      makeGraphTaskResult("doc-1", "Brief", "Schulranzen kaufen", 0.9),
    ];
    const result = combineSearchResults([], graph);

    expect(result).toHaveLength(1);
    // Should use the graph result with the highest score
    expect(result[0].excerpt).toBe("Aufgabe: Schulranzen kaufen");
    expect(result[0].score).toBe(0.9);
  });

  it("limits results to MAX_SOURCES (10)", () => {
    const semantic = Array.from({ length: 15 }, (_, i) =>
      makeSemanticResult(`doc-${i}`, `Title ${i}`, `text ${i}`, 0.9 - i * 0.01),
    );
    const result = combineSearchResults(semantic, []);

    expect(result).toHaveLength(10);
  });

  it("preserves null title from search results", () => {
    const semantic = [
      makeSemanticResult("doc-1", "", "content", 0.8),
    ];
    semantic[0].title = null;
    const result = combineSearchResults(semantic, []);

    expect(result).toHaveLength(1);
    expect(result[0].title).toBeNull();
  });

  it("combines graph:person and graph:task for different documents", () => {
    const graph = [
      makeGraphPersonResult("doc-1", "Brief für Emma", "Emma", 0.9),
      makeGraphTaskResult("doc-2", "Aufgabenliste", "Frist abgeben", 0.85),
    ];
    const result = combineSearchResults([], graph);

    expect(result).toHaveLength(2);
    expect(result[0].document_id).toBe("doc-1");
    expect(result[1].document_id).toBe("doc-2");
  });

  // --- Origin marker population (VAL-SEARCH-023) ---

  it("populates origin 'semantic' for semantic-only results", () => {
    const semantic = [
      makeSemanticResult("doc-1", "Brief", "Inhalt", 0.85),
    ];
    const result = combineSearchResults(semantic, []);
    expect(result).toHaveLength(1);
    expect(result[0].origin).toBe("semantic");
  });

  it("populates origin 'graph' for graph:person results", () => {
    const graph = [
      makeGraphPersonResult("doc-1", "Brief", "Emma", 0.9),
    ];
    const result = combineSearchResults([], graph);
    expect(result).toHaveLength(1);
    expect(result[0].origin).toBe("graph");
  });

  it("populates origin 'graph' for graph:task results", () => {
    const graph = [
      makeGraphTaskResult("doc-1", "Aufgabenliste", "Frist abgeben", 0.85),
    ];
    const result = combineSearchResults([], graph);
    expect(result).toHaveLength(1);
    expect(result[0].origin).toBe("graph");
  });

  it("populates origin 'semantic' when a document has both semantic and graph results (semantic excerpt preferred)", () => {
    // When a document appears in both semantic and graph results, the
    // semantic excerpt is preferred. The origin should reflect the
    // semantic source (since the excerpt comes from semantic search).
    const semantic = [
      makeSemanticResult("doc-1", "Kita-Brief", "Einschulung Emma", 0.85),
    ];
    const graph = [
      makeGraphPersonResult("doc-1", "Kita-Brief", "Emma", 0.95),
    ];
    const result = combineSearchResults(semantic, graph);
    expect(result).toHaveLength(1);
    expect(result[0].origin).toBe("semantic");
  });

  it("populates origin 'graph' when a document has only graph results", () => {
    const graph = [
      makeGraphPersonResult("doc-1", "Brief", "Hanna", 0.85),
      makeGraphTaskResult("doc-1", "Brief", "Schulranzen kaufen", 0.9),
    ];
    const result = combineSearchResults([], graph);
    expect(result).toHaveLength(1);
    expect(result[0].origin).toBe("graph");
  });

  it("populates origin correctly for mixed semantic and graph documents", () => {
    const semantic = [
      makeSemanticResult("doc-1", "Stromrechnung", "Betrag: 45 EUR", 0.8),
    ];
    const graph = [
      makeGraphTaskResult("doc-2", "Aufgabenliste", "Frist abgeben", 0.85),
    ];
    const result = combineSearchResults(semantic, graph);
    expect(result).toHaveLength(2);

    const doc1 = result.find((s) => s.document_id === "doc-1");
    const doc2 = result.find((s) => s.document_id === "doc-2");
    expect(doc1?.origin).toBe("semantic");
    expect(doc2?.origin).toBe("graph");
  });
});

// ---------------------------------------------------------------------------
// buildAgenticSystemPrompt
// ---------------------------------------------------------------------------

describe("buildAgenticSystemPrompt", () => {
  const prompt = buildAgenticSystemPrompt();

  it("follows the speaker even with differently localized documents and examples", () => {
    expect(prompt).toContain("Sprache und Schrift der aktuellen Bitte");
    expect(prompt).toContain("Sprachwunsch geht vor");
    expect(prompt).not.toContain("IMMER auf Deutsch");
  });

  it("instructs Markdown formatting for emphasis", () => {
    expect(prompt).toContain("Markdown");
    expect(prompt).toContain("**fett**");
  });

  it("instructs to use Markdown tables for multi-item, multi-field listings", () => {
    expect(prompt.toLowerCase()).toContain("markdown-tabelle");
  });

  it("instructs to avoid mentioning the same document twice", () => {
    expect(prompt.toLowerCase()).toContain("nur einmal");
  });

  it("allows a tool-free answer only from the conversation itself", () => {
    expect(prompt).toContain("DIREKT ohne Tool-Aufruf");
    expect(prompt).toContain("nur, wenn die Antwort bereits im bisherigen Gespraechsverlauf steht");
  });

  it("requires a family tool for tasks and deadlines instead of the prompt context", () => {
    expect(prompt).toContain(
      "Aufgaben, Fristen und andere private Angaben holst du immer mit dem passenden Familienwerkzeug",
    );
  });

  it("keeps a fully answered document question out of the partial state", () => {
    expect(prompt).toContain("Verwende partial NUR, wenn ein vom Nutzer gefragter Teil offen bleibt");
  });

  it("names the family but keeps private task data out of the context block", () => {
    const withFamily = buildAgenticSystemPrompt({
      members: [{ name: "Hannah", role: "Tochter" }],
      documentCount: 3,
    });
    expect(withFamily).toContain("Hannah");
    expect(withFamily).not.toContain("Anstehende Aufgaben");
  });

  it("requires the concrete document answer before source references", () => {
    expect(prompt).toContain("konkrete Frage im ERSTEN Satz");
    expect(prompt).toContain(
      "Quellen unter der Antwort sind Belege",
    );
    expect(prompt).toContain(
      "konkret erfragte Information in mindestens einem Detailfeld",
    );
    expect(prompt).toContain("nur nach EINEM Fakt aus einem Dokument");
  });

  it("asks for the family-journal voice, not a field read-out", () => {
    expect(prompt).toContain("STIMME");
    expect(prompt).toContain("Familientagebuch, kein Aktenschrank");
    // The source is named inside the sentence; the citations are listed below.
    expect(prompt).toContain('Schreibe niemals "Quelle: …"');
    expect(prompt).toContain("zwei bis vier Sätze");
    // Warmth must never smuggle in an unproven fact.
    expect(prompt).toContain("Keine unbelegte Entwarnung");
    // A worked pair beats an adjective: both the wrong and the right shape.
    expect(prompt).toContain("Falsch (Datenfeld)");
    expect(prompt).toContain("Richtig (Ordilo)");
    // The sample answer is copied verbatim, so it must not teach the prompt's
    // own ASCII transliteration back to the family.
    expect(prompt).toContain("Für einen einzelnen Fakt genügt ein vollständiger Satz");
    expect(prompt).not.toContain("müsst ihr euch darum also nicht kümmern");
    expect(prompt).not.toMatch(/Richtig \(Ordilo\).*(laeuft|gueltig|muesst)/);
  });

  it("keeps the verified document sentences verbatim inside that voice", () => {
    expect(prompt).toContain("geprüften Sätze wortgleich");
    expect(prompt).toContain("keinen neuen Fakt und keine gerechnete Zahl");
  });

  it("lets the agent combine the few tools needed for a reliable answer", () => {
    expect(prompt).toContain("so wenige Tools wie noetig");
    expect(prompt).toContain("verschiedene Wissensraeume verbindet");
    expect(prompt).toContain("voneinander unabhaengige Suchen parallel");
  });

  it("names the deterministic listing tool for a family member's documents", () => {
    expect(prompt).toContain("Dokumente zu Emma");
    expect(prompt).toContain("person_name");
  });

  it("uses add_contact and asks for missing contact details", () => {
    expect(prompt).toContain("verwende add_contact");
    expect(prompt).toContain(
      "einen Namen und mindestens Telefonnummer oder E-Mail-Adresse",
    );
    expect(prompt).toContain(
      "behaupte niemals, Kontakte koennten nicht angelegt werden",
    );
  });
});

describe("buildAgenticSystemPrompt — current date context", () => {
  // 14:30 UTC = 16:30 Europe/Berlin (CEST in August).
  const fixedNow = new Date("2026-08-12T14:30:00Z");
  const prompt = buildAgenticSystemPrompt(undefined, fixedNow);

  it("includes today's date in German long form and ISO format", () => {
    expect(prompt).toContain("Heute ist Mittwoch, 12.08.2026 (2026-08-12)");
  });

  it("includes the current time in Europe/Berlin", () => {
    expect(prompt).toContain("16:30 Uhr (Zeitzone Europe/Berlin)");
  });

  it("instructs to resolve relative dates itself and never ask for today's date", () => {
    expect(prompt).toContain("SELBST in ein konkretes Datum um");
    expect(prompt).toContain("NIEMALS, welches Datum heute ist");
  });

  it("defaults to the real clock when no date is injected", () => {
    // No fixed date — the prompt must still contain a plausible date line.
    expect(buildAgenticSystemPrompt()).toMatch(
      /Heute ist \w+, \d{2}\.\d{2}\.\d{4} \(\d{4}-\d{2}-\d{2}\), \d{2}:\d{2} Uhr/,
    );
  });
});

describe("streamAgenticAnswer — named member document listings", () => {
  beforeEach(() => {
    setApiKey();
    mockCreate.mockReset();
  });

  it("names at most three documents when the list is spoken in Live", async () => {
    const stream = await streamAgenticAnswer("Dokumente zu Emma", [], {
      ...makeNamedMemberDocumentContext(["Impfpass", "Zahnarztbrief", "Sportverein"]),
      responseMode: "voice",
    });
    const lines = await readNdjsonStream(stream);
    const text = lines.find((line) => line.type === "text");

    expect(mockCreate).not.toHaveBeenCalled();
    expect(text?.content).toMatch(
      /^Ich habe 5 bestätigte Dokumente zu Emma gefunden: „[^“]+“, „[^“]+“ und „[^“]+“\. Alle weiteren stehen auf dem Bildschirm\.$/,
    );
  });

  it("lists Emma's documents without relying on model tool selection", async () => {
    const stream = await streamAgenticAnswer(
      "Dokumente zu Emma",
      [],
      makeNamedMemberDocumentContext(),
    );
    const lines = await readNdjsonStream(stream);

    expect(mockCreate).not.toHaveBeenCalled();
    expect(lines).toEqual([
      { type: "tool", tool: "list_documents", state: "start" },
      { type: "tool", tool: "list_documents", state: "done" },
      {
        type: "text",
        content:
          "Ich habe 2 bestätigte Dokumente zu Emma gefunden: „Kita-Brief“ und „Schulzeugnis“.",
      },
      {
        type: "sources",
        sources: [
          {
            document_id: "doc-emma-1",
            title: "Kita-Brief",
            excerpt: "",
            score: 1,
          },
          {
            document_id: "doc-emma-2",
            title: "Schulzeugnis",
            excerpt: "",
            score: 1,
          },
        ],
      },
      { type: "done" },
    ]);
  });

  it.each([
    "Was steht in Emmas Dokumenten?",
    "Zeige mir, was in Emmas Dokumenten steht.",
    "Welche Adresse steht in den Dokumenten zu Emma?",
  ])("keeps the content question %s in the agent flow", async (question) => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        { content: "Im Kita-Brief steht, dass das Sommerfest am Freitag ist." },
      ]),
    );

    const stream = await streamAgenticAnswer(
      question,
      [],
      makeNamedMemberDocumentContext(),
    );
    const lines = await readNdjsonStream(stream);

    expect(mockCreate).toHaveBeenCalled();
    expect(lines).toContainEqual({ type: "tool", tool: "search_documents", state: "start" });
    expect(lines).not.toContainEqual({ type: "tool", tool: "list_documents", state: "start" });
  });

  it.each([
    "Dokumente zu Emma aus 2024",
    "Welche Schul-Dokumente gibt es von Emma?",
  ])("keeps the filtered request %s in the agent flow", async (question) => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([{ content: "Ich prüfe die passende Dokumentenliste." }]),
    );

    const stream = await streamAgenticAnswer(
      question,
      [],
      makeNamedMemberDocumentContext(),
    );
    const lines = await readNdjsonStream(stream);

    expect(mockCreate).toHaveBeenCalled();
    expect(lines).not.toContainEqual({ type: "tool", tool: "list_documents", state: "start" });
  });
});

// ---------------------------------------------------------------------------
// streamAgenticAnswer — present_answer_card (structured answer cards)
// ---------------------------------------------------------------------------

describe("streamAgenticAnswer — present_answer_card", () => {
  // These legacy card tests start after a completed family lookup without page evidence.
  function makeSearchedContext(...args: Parameters<typeof makeToolContext>): ToolContext {
    return { ...makeToolContext(...args), searchedScopes: new Set(["family"]) };
  }

  beforeEach(() => {
    setApiKey();
    mockCreate.mockReset();
  });

  it("sends a card event and skips text/sources round when the card is valid", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        {
          toolCall: {
            index: 0,
            id: "call_1",
            name: "present_answer_card",
            argumentsChunk: JSON.stringify({
              card_type: "termin",
              title: "Zahnarzttermin",
              subtitle: "Emma",
              fields: [{ label: "Datum", value: "12.08.2026" }],
            }),
          },
        },
      ]),
    );

    const toolContext = makeSearchedContext();
    const stream = await streamAgenticAnswer(
      "Wann ist der Zahnarzttermin?",
      [],
      toolContext,
    );
    const lines = await readNdjsonStream(stream);

    expect(lines).toHaveLength(4);
    expect(lines[0]).toMatchObject({
      type: "card",
      card: { type: "termin", title: "Zahnarzttermin" },
    });
    expect(lines[1]).toMatchObject({ type: "sources", sources: [] });
    expect(lines[2]).toEqual({
      type: "response_state",
      state: "answered",
    });
    expect(lines[3]).toEqual({ type: "done" });
    // The card is a terminal action — only one round of the model is used.
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it("drops an uncited buffered lead-in and lets the card carry the answer", async () => {
    // The prose next to a card must pass the same citation guard as a final
    // answer — an unsupported claim must not reach the client.
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        { content: "Die Frist läuft nächste Woche ab." },
        {
          toolCall: {
            index: 0,
            id: "call_1",
            name: "present_answer_card",
            argumentsChunk: JSON.stringify({
              card_type: "dokument",
              title: "Stromrechnung",
              fields: [
                { label: "Betrag", value: "45 EUR" },
                { label: "Fällig", value: "15.09.2026" },
              ],
              source_document_id: "doc-1",
            }),
          },
        },
      ]),
    );

    const toolContext = makeSearchedContext([
      {
        document_id: "doc-1",
        title: "Stromrechnung",
        excerpt: "45 EUR",
        score: 0.9,
      },
    ]);
    const stream = await streamAgenticAnswer(
      "Zeig mir die Rechnungsdetails.",
      [],
      toolContext,
    );
    const lines = await readNdjsonStream(stream);

    expect(lines.some((l) => l.type === "card")).toBe(true);
    expect(lines.filter((l) => l.type === "text")).toEqual([]);
  });

  it("releases a cited buffered lead-in alongside the card", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        { content: "Laut Stromrechnung ist der Betrag fällig." },
        {
          toolCall: {
            index: 0,
            id: "call_1",
            name: "present_answer_card",
            argumentsChunk: JSON.stringify({
              card_type: "dokument",
              title: "Stromrechnung",
              fields: [
                { label: "Betrag", value: "45 EUR" },
                { label: "Fällig", value: "15.09.2026" },
              ],
              source_document_id: "doc-1",
            }),
          },
        },
      ]),
    );

    const toolContext = makeSearchedContext([
      {
        document_id: "doc-1",
        title: "Stromrechnung",
        excerpt: "45 EUR",
        score: 0.9,
      },
    ]);
    const stream = await streamAgenticAnswer(
      "Zeig mir die Rechnungsdetails.",
      [],
      toolContext,
    );
    const lines = await readNdjsonStream(stream);

    expect(lines.filter((l) => l.type === "text")).toEqual([
      {
        type: "text",
        content: "Laut Stromrechnung ist der Betrag fällig.",
      },
    ]);
    expect(lines.some((l) => l.type === "card")).toBe(true);
  });

  it("keeps actionDocumentId when it matches an accumulated source", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        {
          toolCall: {
            index: 0,
            id: "call_1",
            name: "present_answer_card",
            argumentsChunk: JSON.stringify({
              card_type: "dokument",
              title: "Stromrechnung",
              fields: [
                { label: "Betrag", value: "45 EUR" },
                { label: "Fällig", value: "15.09.2026" },
              ],
              source_document_id: "doc-1",
            }),
          },
        },
      ]),
    );

    const toolContext = makeSearchedContext([
      { document_id: "doc-1", title: "Stromrechnung", excerpt: "45 EUR", score: 0.9 },
    ]);
    const stream = await streamAgenticAnswer("Zeig mir die Rechnungsdetails.", [], toolContext);
    const lines = await readNdjsonStream(stream);

    expect(lines[0]).toMatchObject({
      type: "card",
      card: { actionDocumentId: "doc-1" },
    });
  });

  it("sets hasSecret from the database, not from the model", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        {
          toolCall: {
            index: 0,
            id: "call_1",
            name: "present_answer_card",
            argumentsChunk: JSON.stringify({
              card_type: "zugangsdaten",
              title: "Netflix",
              fields: [{ label: "Benutzername", value: "familie@example.de" }],
              source_document_id: "doc-1",
            }),
          },
        },
      ]),
    );

    // The document carries an encrypted secret; the model never sees it.
    const toolContext = makeSearchedContext(
      [{ document_id: "doc-1", title: "Netflix", excerpt: "Login", score: 0.9 }],
      "encrypted-envelope",
      "credentials",
    );

    const stream = await streamAgenticAnswer("Zugangsdaten Netflix?", [], toolContext);
    const lines = await readNdjsonStream(stream);

    expect(lines[0]).toMatchObject({
      type: "card",
      card: { type: "zugangsdaten", actionDocumentId: "doc-1", hasSecret: true },
    });
  });

  it("fills the credentials card from the document, not from the model", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        {
          toolCall: {
            index: 0,
            id: "call_1",
            name: "present_answer_card",
            argumentsChunk: JSON.stringify({
              card_type: "zugangsdaten",
              title: "Netflix",
              // The model never sees URL or user name, so whatever it
              // guesses here must not survive.
              fields: [{ label: "Benutzername", value: "geraten@falsch.de" }],
              source_document_id: "doc-1",
            }),
          },
        },
      ]),
    );

    const toolContext = makeSearchedContext(
      [{ document_id: "doc-1", title: "Netflix", excerpt: "Familienaccount", score: 0.9 }],
      "encrypted-envelope",
      "credentials",
      "- **URL:** https://www.netflix.com\n- **Benutzername:** familie@example.de",
    );
    const stream = await streamAgenticAnswer("Zugangsdaten Netflix?", [], toolContext);
    const lines = await readNdjsonStream(stream);

    expect(lines[0]).toMatchObject({
      type: "card",
      card: {
        type: "zugangsdaten",
        fields: [
          { label: "URL", value: "https://www.netflix.com" },
          { label: "Benutzername", value: "familie@example.de" },
        ],
      },
    });
    expect(JSON.stringify(lines[0])).not.toContain("geraten@falsch.de");
  });

  it("shows no rows rather than guessed ones when the body has no fields", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        {
          toolCall: {
            index: 0,
            id: "call_1",
            name: "present_answer_card",
            argumentsChunk: JSON.stringify({
              card_type: "zugangsdaten",
              title: "WLAN",
              fields: [{ label: "Benutzername", value: "admin@erfunden.de" }],
              source_document_id: "doc-1",
            }),
          },
        },
      ]),
    );

    const toolContext = makeSearchedContext(
      [{ document_id: "doc-1", title: "WLAN", excerpt: "Zettel am Router", score: 0.9 }],
      "encrypted-envelope",
      "credentials",
      "Zettel am Router",
    );
    const stream = await streamAgenticAnswer("Zugangsdaten WLAN?", [], toolContext);
    const lines = await readNdjsonStream(stream);

    expect(lines[0]).toMatchObject({
      type: "card",
      card: { type: "zugangsdaten", fields: [], hasSecret: true },
    });
    expect(JSON.stringify(lines[0])).not.toContain("admin@erfunden.de");
  });

  it("upgrades a card about a credentials document to a credentials card", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        {
          toolCall: {
            index: 0,
            id: "call_1",
            name: "present_answer_card",
            argumentsChunk: JSON.stringify({
              // The model picked the generic type — the card's controls
              // must not depend on it getting the enum right.
              card_type: "dokument",
              title: "Netflix",
              fields: [{ label: "Benutzername", value: "familie@example.de" }],
              source_document_id: "doc-1",
            }),
          },
        },
      ]),
    );

    const toolContext = makeSearchedContext(
      [{ document_id: "doc-1", title: "Netflix", excerpt: "Login", score: 0.9 }],
      "encrypted-envelope",
      "credentials",
    );
    const stream = await streamAgenticAnswer("Zugangsdaten Netflix?", [], toolContext);
    const lines = await readNdjsonStream(stream);

    expect(lines[0]).toMatchObject({
      type: "card",
      card: { type: "zugangsdaten", hasSecret: true },
    });
  });

  it("leaves the card type alone for an ordinary document", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        {
          toolCall: {
            index: 0,
            id: "call_1",
            name: "present_answer_card",
            argumentsChunk: JSON.stringify({
              card_type: "dokument",
              title: "Stromrechnung",
              fields: [
                { label: "Betrag", value: "45 EUR" },
                { label: "Fällig", value: "15.09.2026" },
              ],
              source_document_id: "doc-1",
            }),
          },
        },
      ]),
    );

    const toolContext = makeSearchedContext(
      [{ document_id: "doc-1", title: "Stromrechnung", excerpt: "45 EUR", score: 0.9 }],
      null,
      "invoice",
    );
    const stream = await streamAgenticAnswer("Zeig mir die Rechnungsdetails.", [], toolContext);
    const lines = await readNdjsonStream(stream);

    expect(lines[0]).toMatchObject({ type: "card", card: { type: "dokument" } });
  });

  it("leaves hasSecret false when the document has no secret", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        {
          toolCall: {
            index: 0,
            id: "call_1",
            name: "present_answer_card",
            argumentsChunk: JSON.stringify({
              card_type: "zugangsdaten",
              title: "Netflix",
              fields: [{ label: "Benutzername", value: "familie@example.de" }],
              source_document_id: "doc-1",
            }),
          },
        },
      ]),
    );

    const toolContext = makeSearchedContext([
      { document_id: "doc-1", title: "Netflix", excerpt: "Login", score: 0.9 },
    ], null, "credentials");
    const stream = await streamAgenticAnswer("Zugangsdaten Netflix?", [], toolContext);
    const lines = await readNdjsonStream(stream);

    expect(lines[0]).toMatchObject({ type: "card", card: { hasSecret: false } });
  });

  it("nulls out actionDocumentId when it does not match any accumulated source", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        {
          toolCall: {
            index: 0,
            id: "call_1",
            name: "present_answer_card",
            argumentsChunk: JSON.stringify({
              card_type: "dokument",
              title: "Stromrechnung",
              fields: [
                { label: "Betrag", value: "45 EUR" },
                { label: "Fällig", value: "15.09.2026" },
              ],
              source_document_id: "doc-does-not-exist",
            }),
          },
        },
      ]),
    );

    const toolContext = makeSearchedContext([
      { document_id: "doc-1", title: "Stromrechnung", excerpt: "45 EUR", score: 0.9 },
    ]);
    const stream = await streamAgenticAnswer("Zeig mir die Rechnungsdetails.", [], toolContext);
    const lines = await readNdjsonStream(stream);

    expect(lines[0]).toMatchObject({
      type: "card",
      card: { actionDocumentId: null },
    });
  });

  it("reports each real tool call so progress is not invented client-side", async () => {
    // The client used to tick steps off on a timer; it now renders exactly
    // what these events say ran.
    mockCreate
      .mockResolvedValueOnce(
        fakeOpenAIStream([
          {
            toolCall: {
              index: 0,
              id: "call_1",
              name: "list_tasks",
              argumentsChunk: "{}",
            },
          },
        ]),
      )
      .mockResolvedValueOnce(
        fakeOpenAIStream([{ content: "Diese Woche steht nichts an." }]),
      );

    const stream = await streamAgenticAnswer(
      "Was muss ich diese Woche erledigen?",
      [],
      makeSearchedContext(),
    );
    const lines = await readNdjsonStream(stream);

    const toolEvents = lines.filter((l) => l.type === "tool");
    expect(toolEvents).toEqual([
      { type: "tool", tool: "list_tasks", state: "start" },
      { type: "tool", tool: "list_tasks", state: "done" },
    ]);
    // No event claims a tool that was never called.
    expect(
      toolEvents.some((e) => e.tool === "search_documents"),
    ).toBe(false);
  });

  it("emits no tool events when the model answers without calling one", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([{ content: "Hallo! Wie kann ich helfen?" }]),
    );

    const stream = await streamAgenticAnswer("Hallo", [], makeSearchedContext());
    const lines = await readNdjsonStream(stream);

    expect(lines.filter((l) => l.type === "tool")).toHaveLength(0);
  });

  it("falls back to a text answer when the card arguments are invalid", async () => {
    mockCreate
      .mockResolvedValueOnce(
        fakeOpenAIStream([
          {
            toolCall: {
              index: 0,
              id: "call_1",
              name: "present_answer_card",
              // Missing required "fields" → fails schema validation.
              argumentsChunk: JSON.stringify({
                card_type: "termin",
                title: "Zahnarzttermin",
              }),
            },
          },
        ]),
      )
      .mockResolvedValueOnce(
        fakeOpenAIStream([{ content: "Der Termin ist am 12.08.2026." }]),
      );

    const toolContext = makeSearchedContext();
    const stream = await streamAgenticAnswer("Wann?", [], toolContext);
    const lines = await readNdjsonStream(stream);

    expect(lines.some((l) => l.type === "card")).toBe(false);
    expect(lines).toContainEqual({
      type: "text",
      content: "Der Termin ist am 12.08.2026.",
    });
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });

  it("answers a document question instead of showing an empty source card", async () => {
    mockCreate
      .mockResolvedValueOnce(
        fakeOpenAIStream([
          {
            toolCall: {
              index: 0,
              id: "call_1",
              name: "present_answer_card",
              argumentsChunk: JSON.stringify({
                card_type: "dokument",
                title: "Vorläufiges Deutschlandticket für Schüler:innen",
                subtitle: "Hanna Erb",
                fields: [],
                source_document_id: "ticket-doc",
              }),
            },
          },
        ]),
      )
      .mockResolvedValueOnce(
        fakeOpenAIStream([
          {
            content:
              "Laut dem vorläufigen Deutschlandticket ist Hannas Ticket bis zum **31. August 2027** gültig.",
          },
        ]),
      );

    const source = {
      document_id: "ticket-doc",
      title: "Vorläufiges Deutschlandticket für Schüler:innen",
      excerpt:
        "Das Ticket gilt vom 1. September 2026 bis zum 31. August 2027.",
      score: 0.94,
    };
    const stream = await streamAgenticAnswer(
      "Wie lange ist das Deutschland-Ticket von Hanna gültig?",
      [],
      makeSearchedContext([source]),
    );
    const lines = await readNdjsonStream(stream);

    expect(lines.some((line) => line.type === "card")).toBe(false);
    expect(lines).toContainEqual({
      type: "text",
      content:
        "Laut dem vorläufigen Deutschlandticket ist Hannas Ticket bis zum **31. August 2027** gültig.",
    });
    expect(lines).toContainEqual({ type: "sources", sources: [source] });
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });

  it("enforces prose for a single document fact even when the card is valid", async () => {
    mockCreate
      .mockResolvedValueOnce(
        fakeOpenAIStream([
          {
            toolCall: {
              index: 0,
              id: "call_1",
              name: "present_answer_card",
              argumentsChunk: JSON.stringify({
                card_type: "dokument",
                title: "Stromrechnung",
                fields: [{ label: "Betrag", value: "45 EUR" }],
                source_document_id: "doc-1",
              }),
            },
          },
        ]),
      )
      .mockResolvedValueOnce(
        fakeOpenAIStream([
          {
            content:
              "Laut der Stromrechnung beträgt der Abschlag **45 Euro**.",
          },
        ]),
      );

    const source = {
      document_id: "doc-1",
      title: "Stromrechnung",
      excerpt: "Monatlicher Abschlag: 45 EUR",
      score: 0.9,
    };
    const stream = await streamAgenticAnswer(
      "Wie hoch ist der Abschlag?",
      [],
      makeSearchedContext([source]),
    );
    const lines = await readNdjsonStream(stream);

    expect(lines.some((line) => line.type === "card")).toBe(false);
    expect(lines).toContainEqual({
      type: "text",
      content: "Laut der Stromrechnung beträgt der Abschlag **45 Euro**.",
    });
    expect(lines).toContainEqual({ type: "sources", sources: [source] });
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });

  it("rejects a card whose text contains hedging language and asks for plain text instead", async () => {
    mockCreate
      .mockResolvedValueOnce(
        fakeOpenAIStream([
          {
            toolCall: {
              index: 0,
              id: "call_1",
              name: "present_answer_card",
              argumentsChunk: JSON.stringify({
                card_type: "termin",
                title: "Vermutlich ein Termin",
                fields: [{ label: "Datum", value: "12.08.2026" }],
              }),
            },
          },
        ]),
      )
      .mockResolvedValueOnce(
        fakeOpenAIStream([{ content: "Der Termin ist am 12.08.2026." }]),
      );

    const toolContext = makeSearchedContext();
    const stream = await streamAgenticAnswer("Wann?", [], toolContext);
    const lines = await readNdjsonStream(stream);

    expect(lines.some((l) => l.type === "card")).toBe(false);
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// streamAgenticAnswer — text buffering + final-answer guardrails
// ---------------------------------------------------------------------------

describe("streamAgenticAnswer — text buffering and hedging guardrail", () => {
  beforeEach(() => {
    setApiKey();
    mockCreate.mockReset();
  });

  it("throws ChatError when OPENAI_API_KEY is not set", async () => {
    clearApiKey();

    await expect(
      streamAgenticAnswer("Frage", [], makeToolContext()),
    ).rejects.toThrow(ChatError);
  });

  it("never shows a short preamble on the way to a tool call", async () => {
    // Text below the release threshold stays in the hold-back buffer —
    // when the round ends with tool calls it is discarded silently, so
    // short preambles never flash on screen at all.
    mockCreate
      .mockResolvedValueOnce(
        fakeOpenAIStream([
          { content: "Ich schaue kurz nach" },
          {
            toolCall: {
              index: 0,
              id: "call_1",
              name: "list_tasks",
              argumentsChunk: "{}",
            },
          },
        ]),
      )
      .mockResolvedValueOnce(
        fakeOpenAIStream([{ content: "Diese Woche steht nichts an." }]),
      );

    const stream = await streamAgenticAnswer(
      "Was steht diese Woche an?",
      [],
      makeToolContext(),
    );
    const lines = await readNdjsonStream(stream);

    expect(
      lines.some(
        (l) => l.type === "text" && String(l.content).includes("schaue"),
      ),
    ).toBe(false);
    expect(lines.some((l) => l.type === "replace")).toBe(false);
    expect(lines).toContainEqual({
      type: "text",
      content: "Diese Woche steht nichts an.",
    });
  });

  it("retracts a long preamble once the round turns out to call tools", async () => {
    // A preamble past the release threshold already streamed (it looked
    // like a real answer). When the tool call arrives, it must be
    // retracted so only the final answer remains visible.
    const longPreamble =
      "Ich schaue kurz in deinen Dokumenten und Aufgaben nach.";
    mockCreate
      .mockResolvedValueOnce(
        fakeOpenAIStream([
          { content: longPreamble },
          {
            toolCall: {
              index: 0,
              id: "call_1",
              name: "list_tasks",
              argumentsChunk: "{}",
            },
          },
        ]),
      )
      .mockResolvedValueOnce(
        fakeOpenAIStream([{ content: "Diese Woche steht nichts an." }]),
      );

    const stream = await streamAgenticAnswer(
      "Was steht diese Woche an?",
      [],
      makeToolContext(),
    );
    const lines = await readNdjsonStream(stream);

    // The preamble streamed live, then was retracted when the tool call
    // arrived, then the final answer streamed.
    expect(lines).toContainEqual({ type: "text", content: longPreamble });
    expect(lines).toContainEqual({ type: "replace", content: "" });

    // Applying the events in order (text appends, replace overwrites)
    // leaves only the final answer visible.
    let visible = "";
    for (const line of lines) {
      if (line.type === "text") visible += line.content as string;
      if (line.type === "replace") visible = line.content as string;
    }
    expect(visible).toBe("Diese Woche steht nichts an.");
  });

  it("runs independent tool calls from the same round in parallel", async () => {
    mockCreate
      .mockResolvedValueOnce(
        fakeOpenAIStream([
          {
            toolCall: {
              index: 0,
              id: "call_1",
              name: "list_tasks",
              argumentsChunk: "{}",
            },
          },
          {
            toolCall: {
              index: 1,
              id: "call_2",
              name: "list_family_members",
              argumentsChunk: "{}",
            },
          },
        ]),
      )
      .mockResolvedValueOnce(
        fakeOpenAIStream([{ content: "Alles im Blick." }]),
      );

    const stream = await streamAgenticAnswer(
      "Wer gehört zur Familie und was steht an?",
      [],
      makeToolContext(),
    );
    const lines = await readNdjsonStream(stream);

    const toolEvents = lines.filter((l) => l.type === "tool");
    // Both tools start before either finishes — sequential execution
    // would interleave start/done pairs instead.
    expect(toolEvents.slice(0, 2)).toEqual([
      { type: "tool", tool: "list_tasks", state: "start" },
      { type: "tool", tool: "list_family_members", state: "start" },
    ]);
    expect(toolEvents.filter((e) => e.state === "done")).toHaveLength(2);
    expect(lines).toContainEqual({ type: "text", content: "Alles im Blick." });
  });

  it("finishes without another model round when only answer metadata follows valid text", async () => {
    const answer =
      "Das Deutschlandticket kostet ab Januar 63 Euro pro Monat.";
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        { content: answer },
        {
          toolCall: {
            index: 0,
            id: "call_state",
            name: "set_response_state",
            argumentsChunk: JSON.stringify({ state: "answered" }),
          },
        },
        {
          toolCall: {
            index: 1,
            id: "call_suggestion",
            name: "suggest_next_action",
            argumentsChunk: JSON.stringify({
              label: "Kosten vergleichen",
              prompt: "Vergleiche die Kosten mit Einzelfahrten.",
            }),
          },
        },
      ]),
    );

    const stream = await streamAgenticAnswer(
      "Was kostet das Deutschlandticket?",
      [],
      makeToolContext(),
    );
    const lines = await readNdjsonStream(stream);

    expect(lines.filter((line) => line.type === "text")).toEqual([
      { type: "text", content: answer },
    ]);
    expect(lines.some((line) => line.type === "replace")).toBe(false);
    expect(lines).toContainEqual({
      type: "response_state",
      state: "answered",
    });
    expect(lines).toContainEqual({
      type: "suggestion",
      suggestion: {
        label: "Kosten vergleichen",
        prompt: "Vergleiche die Kosten mit Einzelfahrten.",
      },
    });
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it("streams a long final answer incrementally once past the release threshold", async () => {
    const firstChunk =
      "Das ist eine ausführliche Antwort, die mehr als achtundvierzig Zeichen hat, ";
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        { content: firstChunk },
        { content: "und sie geht noch weiter." },
      ]),
    );

    const stream = await streamAgenticAnswer("Hi", [], makeToolContext());
    const lines = await readNdjsonStream(stream);

    // The first chunk crosses the release threshold and streams
    // immediately; everything after streams piece by piece.
    expect(lines.filter((l) => l.type === "text")).toEqual([
      { type: "text", content: firstChunk },
      { type: "text", content: "und sie geht noch weiter." },
    ]);
    expect(lines[lines.length - 1]).toEqual({ type: "done" });
  });

  it("flushes a short final answer in one piece at the end of the round", async () => {
    // Answers below the release threshold are held back while the round
    // streams and flushed once the round proves to be tool-free.
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([{ content: "Hallo, " }, { content: "Emma!" }]),
    );

    const stream = await streamAgenticAnswer("Hi", [], makeToolContext());
    const lines = await readNdjsonStream(stream);

    expect(lines.filter((l) => l.type === "text")).toEqual([
      { type: "text", content: "Hallo, Emma!" },
    ]);
  });

  it("uses low reasoning with the tool-enabled Responses API", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([{ content: "Hallo!" }]),
    );

    const stream = await streamAgenticAnswer("Hi", [], makeToolContext());
    await readNdjsonStream(stream);

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        // Measured live: reasoning-free tool rounds lose the nuanced
        // document behaviours (deixis, ambiguity, tone) without moving
        // p50/p95 — the effort stays.
        reasoning: { effort: "low" },
        store: false,
      }),
      // Every round carries its watchdog signal, with or without a
      // client-side abort signal underneath.
      { signal: expect.anything() },
    );
  });

  it("keeps text turns on the full prompt, low reasoning and every tool", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([{ content: "Hallo!" }]),
    );

    const stream = await streamAgenticAnswer("Hi", [], makeToolContext());
    await readNdjsonStream(stream);

    const request = mockCreate.mock.calls[0][0];
    expect(request.instructions).not.toContain("SPRACHMODUS");
    expect(request.tools.map((tool: { name: string }) => tool.name)).toContain(
      "present_answer_card",
    );
  });

  it("answers Live voice turns briefly, without reasoning time, and keeps answer cards", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([{ content: "Hallo!" }]),
    );

    const stream = await streamAgenticAnswer("Hi", [], {
      ...makeToolContext(),
      responseMode: "voice",
    });
    await readNdjsonStream(stream);

    const request = mockCreate.mock.calls[0][0];
    expect(request.reasoning).toEqual({ effort: "none" });
    expect(request.store).toBe(false);
    expect(request.instructions).toContain("SPRACHMODUS");
    expect(request.instructions).toContain("ein bis drei kurzen");
    // The evidence rules stay part of the prompt in voice mode.
    expect(request.instructions).toContain("answer_from_documents");
    const toolNames = request.tools.map((tool: { name: string }) => tool.name);
    // Credentials and contacts only reach the screen through a card.
    expect(toolNames).toContain("present_answer_card");
    expect(request.instructions).toContain("Lies Benutzernamen, Passwörter und Geheimnisse nie vor");
    expect(toolNames).toContain("read_document");
  });

  it("names the opened family document on voice and text read steps", async () => {
    const documentId = "11111111-2222-4333-8444-555555555555";
    const readCall = () =>
      fakeOpenAIStream([
        {
          toolCall: {
            index: 0,
            id: "call_read",
            name: "read_document",
            argumentsChunk: JSON.stringify({
              document_id: documentId,
              question: "Wann ist das Fest?",
            }),
          },
        },
      ]);
    const source: ChatSource = {
      document_id: documentId,
      title: "Kita-Brief",
      excerpt: "Sommerfest",
      score: 0.9,
      origin: "semantic",
    };

    mockCreate
      .mockResolvedValueOnce(readCall())
      .mockResolvedValue(mockResponse("Das steht im Kita-Brief."));
    const voiceLines = await readNdjsonStream(
      await streamAgenticAnswer("Wann ist das Fest?", [], {
        ...makeToolContext([source]),
        responseMode: "voice",
      }),
    );
    expect(voiceLines).toContainEqual({
      type: "tool",
      tool: "read_document",
      state: "start",
      title: "Kita-Brief",
    });

    mockCreate.mockReset();
    mockCreate
      .mockResolvedValueOnce(readCall())
      .mockResolvedValue(mockResponse("Das steht im Kita-Brief."));
    const textLines = await readNdjsonStream(
      await streamAgenticAnswer("Wann ist das Fest?", [], makeToolContext([source])),
    );
    expect(textLines).toContainEqual({
      type: "tool",
      tool: "read_document",
      state: "start",
      title: "Kita-Brief",
    });
  });

  it("requires the public source when family and Web evidence are mixed", async () => {
    mockCreate
      .mockResolvedValueOnce(
        fakeOpenAIStream([
          { content: "Laut Hannas Ticket gelten die neuen Regeln." },
        ]),
      )
      .mockResolvedValueOnce(
        mockResponse(
          "Die neuen Regeln gelten laut Bundesregierung Deutschlandticket.",
        ),
      );
    const context = makeToolContext([
      {
        document_id: "doc-1",
        title: "Hannas Ticket",
        excerpt: "Gültig bis August",
        score: 0.9,
        origin: "semantic",
      },
      {
        document_id: "web-1",
        title: "Bundesregierung Deutschlandticket",
        excerpt: "Aktuelle Regeln",
        score: 0.8,
        origin: "web",
        url: "https://example.org/ticket",
      },
    ]);

    const stream = await streamAgenticAnswer("Was gilt aktuell?", [], context);
    const lines = await readNdjsonStream(stream);

    expect(lines).toContainEqual({
      type: "text",
      content:
        "Die neuen Regeln gelten laut Bundesregierung Deutschlandticket.",
    });
    // The uncited draft was buffered and never reached the client — the
    // validated correction is the first and only answer text sent.
    expect(lines).not.toContainEqual({
      type: "text",
      content: "Laut Hannas Ticket gelten die neuen Regeln.",
    });
    expect(lines.filter((l) => l.type === "replace")).toEqual([]);
  });

  it("fails closed when a sourced answer remains uncited", async () => {
    mockCreate
      .mockResolvedValueOnce(
        fakeOpenAIStream([{ content: "Die Regel gilt ab Januar." }]),
      )
      .mockResolvedValueOnce(mockResponse("Sie gilt ab Januar."));
    const context = makeToolContext([
      {
        document_id: "web-1",
        title: "Bundesregierung Deutschlandticket",
        excerpt: "Aktuelle Regeln",
        score: 0.8,
        origin: "web",
        url: "https://example.org/ticket",
      },
    ]);

    const stream = await streamAgenticAnswer("Was gilt aktuell?", [], context);
    const lines = await readNdjsonStream(stream);

    expect(lines).toContainEqual({
      type: "text",
      content: FAIL_CLOSED_CITATION,
    });
    // The unsupported claim was never streamed before the check ran.
    expect(lines).not.toContainEqual({
      type: "text",
      content: "Die Regel gilt ab Januar.",
    });
    expect(lines.filter((l) => l.type === "replace")).toEqual([]);
  });

  it("releases a validated source-backed answer in one piece", async () => {
    // With sources present, the answer is buffered for the whole-answer
    // guardrails instead of streaming chunk by chunk.
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        { content: "Die neuen Regeln gelten laut " },
        { content: "Bundesregierung Deutschlandticket." },
      ]),
    );
    const context = makeToolContext([
      {
        document_id: "web-1",
        title: "Bundesregierung Deutschlandticket",
        excerpt: "Aktuelle Regeln",
        score: 0.8,
        origin: "web",
        url: "https://example.org/ticket",
      },
    ]);

    const stream = await streamAgenticAnswer("Was gilt aktuell?", [], context);
    const lines = await readNdjsonStream(stream);

    expect(lines.filter((l) => l.type === "text")).toEqual([
      {
        type: "text",
        content:
          "Die neuen Regeln gelten laut Bundesregierung Deutschlandticket.",
      },
    ]);
    expect(lines.filter((l) => l.type === "replace")).toEqual([]);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it("sends only the corrected answer when the first final answer hedges", async () => {
    // The hedged draft must never reach the client — only the regenerated
    // clean answer is streamed (as a single chunk).
    mockCreate
      .mockResolvedValueOnce(
        fakeOpenAIStream([
          { content: "Ich glaube, " },
          { content: "die Frist ist bald." },
        ]),
      )
      .mockResolvedValueOnce(
        mockResponse("Die Frist ist der 15. August."),
      );

    const stream = await streamAgenticAnswer(
      "Wann ist die Frist?",
      [],
      makeToolContext(),
    );
    const lines = await readNdjsonStream(stream);

    const textEvents = lines.filter((l) => l.type === "text");
    expect(textEvents).toEqual([
      { type: "text", content: "Die Frist ist der 15. August." },
    ]);
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });

  it("sends only the fail-closed message when hedging persists after the retry", async () => {
    mockCreate
      .mockResolvedValueOnce(
        fakeOpenAIStream([{ content: "Vermutlich ist die Frist bald." }]),
      )
      .mockResolvedValueOnce(
        mockResponse("Wahrscheinlich ist die Frist bald."),
      );

    const stream = await streamAgenticAnswer("Wann?", [], makeToolContext());
    const lines = await readNdjsonStream(stream);

    const textEvents = lines.filter((l) => l.type === "text");
    expect(textEvents).toEqual([
      { type: "text", content: FAIL_CLOSED_HEDGING },
    ]);
    // Nothing hedged ever reached the client.
    const streamedText = textEvents.map((e) => e.content).join("");
    expect(containsHedgingLanguage(streamedText)).toBe(false);
  });

  it("replaces the partial answer when hedging is detected mid-stream", async () => {
    // The first chunk is past the release threshold and streams live; the
    // hedging phrase only completes in a later chunk. The already-visible
    // partial answer must be replaced by the regenerated one — the client
    // never keeps a mix.
    const cleanChunk =
      "Die Frist für das Kita-Formular läuft schon sehr bald ab, ";
    mockCreate
      .mockResolvedValueOnce(
        fakeOpenAIStream([
          { content: cleanChunk },
          { content: "vermutlich sogar morgen." },
        ]),
      )
      .mockResolvedValueOnce(
        mockResponse("Die Frist ist der 15. August."),
      );

    const stream = await streamAgenticAnswer(
      "Wann ist die Frist?",
      [],
      makeToolContext(),
    );
    const lines = await readNdjsonStream(stream);

    expect(lines).toContainEqual({ type: "text", content: cleanChunk });
    expect(lines.filter((l) => l.type === "replace")).toEqual([
      { type: "replace", content: "Die Frist ist der 15. August." },
    ]);

    // Reconstruct what the client shows: partial text, then replacement.
    let visible = "";
    for (const line of lines) {
      if (line.type === "text") visible += line.content as string;
      if (line.type === "replace") visible = line.content as string;
    }
    expect(visible).toBe("Die Frist ist der 15. August.");
    expect(containsHedgingLanguage(visible)).toBe(false);
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });

  it("catches a hedging phrase split across chunk boundaries", async () => {
    // The first chunk ends with "Ich gla" and streams out (not yet a
    // forbidden phrase); the completing "ube, …" must be caught by the
    // rolling tail check before it shows.
    mockCreate
      .mockResolvedValueOnce(
        fakeOpenAIStream([
          { content: "Zum Thema Frist in deinen ganzen Unterlagen: Ich gla" },
          { content: "ube, die Frist ist bald." },
        ]),
      )
      .mockResolvedValueOnce(
        mockResponse("Die Frist ist der 15. August."),
      );

    const stream = await streamAgenticAnswer("Wann?", [], makeToolContext());
    const lines = await readNdjsonStream(stream);

    expect(lines.filter((l) => l.type === "replace")).toEqual([
      { type: "replace", content: "Die Frist ist der 15. August." },
    ]);
    // The completing chunk never reached the client as text.
    expect(
      lines.some(
        (l) => l.type === "text" && String(l.content).includes("ube"),
      ),
    ).toBe(false);
  });

  it("retracts the partial answer when the model stream fails mid-answer", async () => {
    // The connection drops after text already streamed — the partial,
    // unpersisted answer must not stay on screen next to the error.
    const cleanChunk =
      "Die Frist für das Kita-Formular läuft schon sehr bald ab, ";
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStreamThenThrow(
        [{ content: cleanChunk }],
        new Error("connection reset"),
      ),
    );

    const stream = await streamAgenticAnswer("Wann?", [], makeToolContext());
    const lines = await readNdjsonStream(stream);

    expect(lines).toContainEqual({ type: "text", content: cleanChunk });
    expect(lines).toContainEqual({ type: "replace", content: "" });
    expect(lines[lines.length - 1]).toMatchObject({
      type: "error",
      code: "CHAT_FAILED",
    });

    // Reconstructing the client view ends with an empty bubble.
    let visible = "";
    for (const line of lines) {
      if (line.type === "text") visible += line.content as string;
      if (line.type === "replace") visible = line.content as string;
    }
    expect(visible).toBe("");
  });

  it("emits no retraction when the stream fails before any text was released", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStreamThenThrow(
        [{ content: "kurz" }],
        new Error("connection reset"),
      ),
    );

    const stream = await streamAgenticAnswer("Wann?", [], makeToolContext());
    const lines = await readNdjsonStream(stream);

    expect(lines.some((l) => l.type === "replace")).toBe(false);
    expect(lines[lines.length - 1]).toMatchObject({
      type: "error",
      code: "CHAT_FAILED",
    });
  });
});

// ---------------------------------------------------------------------------
// streamAgenticAnswer — confirmation requests
// ---------------------------------------------------------------------------

describe("streamAgenticAnswer — confirmation requests", () => {
  beforeEach(() => {
    setApiKey();
    mockCreate.mockReset();
  });

  it("emits one confirmation_request per proposed write in the same round", async () => {
    mockCreate
      .mockResolvedValueOnce(
        fakeOpenAIStream([
          {
            toolCall: {
              index: 0,
              id: "call_1",
              name: "add_task",
              argumentsChunk: JSON.stringify({ title: "Anmeldung abschicken" }),
            },
          },
          {
            toolCall: {
              index: 1,
              id: "call_2",
              name: "add_task",
              argumentsChunk: JSON.stringify({ title: "Elternabend eintragen" }),
            },
          },
        ]),
      )
      .mockResolvedValueOnce(
        fakeOpenAIStream([{ content: "Ich habe beide Aufgaben vorbereitet." }]),
      );

    const stream = await streamAgenticAnswer(
      "Leg zwei Aufgaben an",
      [],
      makeToolContext(),
    );
    const lines = await readNdjsonStream(stream);

    const confirmations = lines.filter(
      (line) => line.type === "confirmation_request",
    );
    expect(confirmations).toHaveLength(2);
    expect(confirmations[0]).toMatchObject({
      tool_name: "add_task",
      needs_confirmation: true,
      action_args: { title: "Anmeldung abschicken" },
    });
    expect(confirmations[1]).toMatchObject({
      tool_name: "add_task",
      needs_confirmation: true,
      action_args: { title: "Elternabend eintragen" },
    });
    // Each proposal carries a stable, unique idempotency key.
    for (const confirmation of confirmations) {
      expect(typeof confirmation.action_id).toBe("string");
      expect(confirmation.action_id).toBeTruthy();
    }
    expect(confirmations[0].action_id).not.toBe(confirmations[1].action_id);
  });

  it("refuses a model-originated confirmed=true call and points to the card", async () => {
    mockCreate
      .mockResolvedValueOnce(
        fakeOpenAIStream([
          {
            toolCall: {
              index: 0,
              id: "call_1",
              name: "add_task",
              argumentsChunk: JSON.stringify({
                title: "Anmeldung abschicken",
                confirmed: true,
              }),
            },
          },
        ]),
      )
      .mockResolvedValueOnce(
        fakeOpenAIStream([{ content: "Tippe dazu oben auf Übernehmen." }]),
      );

    const stream = await streamAgenticAnswer(
      "Ja, leg die Aufgabe an",
      [],
      makeToolContext(),
    );
    const lines = await readNdjsonStream(stream);

    // The tool result fed back to the model is a refusal, not a write.
    const secondRoundInput = mockCreate.mock.calls[1][0]
      .input as Array<{ type?: string; output?: string }>;
    const toolOutput = secondRoundInput.find(
      (item) => item.type === "function_call_output",
    );
    expect(toolOutput?.output).toContain("Aktionskarte");
    expect(toolOutput?.output).not.toContain('"success":true');

    // No card confirmation event, no second confirmation round.
    expect(
      lines.some((line) => line.type === "confirmation_request"),
    ).toBe(false);
  });
});

describe("asksSeveralThings", () => {
  it.each([
    "Nenne die Kündigungsfrist und erläutere mir, warum sie gilt.",
    "Und wann endet der Vertrag und was kostet er danach?",
    "Wann endet der Vertrag und was kostet er danach?",
    "Bis wann muss ich zahlen und kannst du mir eine Erinnerung schreiben?",
    "Wie lange gilt das Ticket? Und gibt es ein günstigeres?",
    "Wann ist der Elternabend und beschreib kurz, worum es geht.",
  ])("sees a second part in %s", (question) => {
    expect(asksSeveralThings(question)).toBe(true);
  });
  it.each([
    "Bis wann kann ich den Handyvertrag kündigen?",
    "Und wie sollten wir bezahlen?",
    "Wann ist der Elternabend für Mia und Paul nächste Woche?",
    "Was steht in der Rechnung von Strom und Gas?",
    "das bahndings von Hannah wie lang geht das noch?",
  ])("keeps %s as one question", (question) => {
    expect(asksSeveralThings(question)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Spoken answers
// ---------------------------------------------------------------------------

describe("plainVoiceText", () => {
  it("removes emphasis without touching the words", () => {
    expect(plainVoiceText("Das Ticket gilt bis **31. August 2027**.")).toBe(
      "Das Ticket gilt bis 31. August 2027.",
    );
  });

  it("removes list markers, headings and quotes", () => {
    expect(plainVoiceText("## Termine\n- Elternabend\n- Schulfest")).toBe(
      "Termine\nElternabend\nSchulfest",
    );
  });

  it("keeps the label of a link and drops its destination", () => {
    expect(plainVoiceText("Siehe [den Kita-Brief](https://example.org/brief).")).toBe(
      "Siehe den Kita-Brief.",
    );
  });

  it("keeps the cells of a table and drops only the dashed row", () => {
    expect(
      plainVoiceText(
        "Das steht an:\n\n| Aufgabe | Frist |\n|---|---|\n| Fahrkarte kündigen | 10. August |",
      ),
    ).toBe("Das steht an:\n\nAufgabe, Frist\n\nFahrkarte kündigen, 10. August");
  });

  it("never turns a table-only answer into blank text", () => {
    const spoken = plainVoiceText("| Aufgabe | Frist |\n| --- | --- |\n| Obst | Montag |");
    expect(spoken.trim()).not.toBe("");
    expect(spoken).toContain("Obst");
    expect(spoken).toContain("Montag");
  });

  it("works when a marker pair is split across two streamed chunks", () => {
    expect(plainVoiceText("Der Beitrag ist *") + plainVoiceText("*49 Euro**.")).toBe(
      "Der Beitrag ist 49 Euro.",
    );
  });
});

// ---------------------------------------------------------------------------
// Unproven numbers in document answers
// ---------------------------------------------------------------------------

describe("unsupportedAnswerNumbers", () => {
  const input = [
    { role: "user" as const, content: "Was kostet die Mitgliedschaft pro Kind?" },
    {
      type: "function_call_output" as const,
      call_id: "call-1",
      output: "Monatlicher Grundbeitrag 01.10.26 49 €, Folgeabbuchungen 92,17 €",
    },
  ];

  it("flags a sum the model computed itself", () => {
    expect(
      unsupportedAnswerNumbers(
        "Je Kind sind das 49 € — zusammen 98 € im Monat.",
        input,
        "Der Grundbeitrag beträgt 49 € je Kind.",
      ),
    ).toEqual(["98"]);
  });

  it("accepts numbers from the tool results and reworded dates", () => {
    expect(
      unsupportedAnswerNumbers(
        "Der Grundbeitrag von 49 € gilt je Kind ab dem 1.10.26, die Folgeabbuchung beträgt 92,17 €.",
        input,
        "Der Grundbeitrag beträgt 49 € je Kind.",
      ),
    ).toEqual([]);
  });

  it("accepts a year the evidence writes as a full date", () => {
    expect(
      unsupportedAnswerNumbers(
        "Der Vertrag läuft noch bis 2027.",
        [{ type: "function_call_output" as const, call_id: "call-1", output: "Gültig bis 31.08.2027" }],
        "Das Ticket gilt bis zum 31. August 2027.",
      ),
    ).toEqual([]);
  });

  it("does not let a larger quoted number cover a smaller invented one", () => {
    expect(
      unsupportedAnswerNumbers(
        "Der Kurs kostet 49 €.",
        [{ type: "function_call_output" as const, call_id: "call-1", output: "Kursgebühr 149 €" }],
        "Die Kursgebühr beträgt 149 €.",
      ),
    ).toEqual(["49"]);
  });

  it("does not treat the model's own rejected tool arguments as evidence", () => {
    expect(
      unsupportedAnswerNumbers(
        "Die Folgeabbuchung beträgt 88,20 €.",
        [
          { role: "user" as const, content: "Was zahlen wir monatlich?" },
          {
            type: "function_call" as const,
            call_id: "call-1",
            name: "answer_from_documents",
            arguments: JSON.stringify({ claims: [{ text: "Zusammen 88,20 € im Monat." }] }),
          },
          { type: "function_call_output" as const, call_id: "call-1", output: "{\"error\":\"Beleg abgelehnt\"}" },
        ],
        "Der Grundbeitrag beträgt 44,10 € je Kind.",
      ),
    ).toEqual(["88,20"]);
  });

  it("does not let a rejected round's error text vouch for its wrong number", () => {
    expect(
      unsupportedAnswerNumbers(
        "Die Folgeabbuchung beträgt 44,10 €.",
        [
          { role: "user" as const, content: "Was kostet die Vorabnutzung?" },
          {
            type: "function_call_output" as const,
            call_id: "call-1",
            output: JSON.stringify({
              error: "Die Aussage nennt bei „Folgeabbuchungen“ den Betrag 44,10 €, der Beleg zeigt dort 92,17 €.",
            }),
          },
          {
            type: "function_call_output" as const,
            call_id: "call-2",
            output: JSON.stringify({ pages: [{ page_number: 1, text: "Folgeabbuchungen = 92,17 €" }] }),
          },
        ],
        "",
      ),
    ).toEqual(["44,10"]);
  });

  it("splits only dates into their parts, never amounts", () => {
    const evidence = [{ type: "function_call_output" as const, call_id: "call-1", output: "Gültig ab 01.10.26, Betrag 92,17 €" }];
    expect(
      unsupportedAnswerNumbers("Das Abo läuft im Monat 10, das Jahr 26 ist belegt.", evidence, ""),
    ).toEqual([]);
    expect(
      unsupportedAnswerNumbers("Der offene Restbetrag von 17 € fehlt.", evidence, ""),
    ).toEqual(["17"]);
  });
});

describe("streamAgenticAnswer — spoken answers", () => {
  it("sends voice text without Markdown even when the model uses it", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        { content: "Der Grundbeitrag ist **49 €** pro Monat. Das steht so im Vertrag." },
      ]),
    );

    const lines = await readNdjsonStream(
      await streamAgenticAnswer("Was kostet die Mitgliedschaft?", [], {
        ...makeToolContext(),
        responseMode: "voice",
      }),
    );

    const spoken = lines
      .filter((line) => line.type === "text")
      .map((line) => line.content)
      .join("");
    expect(spoken).toBe(
      "Der Grundbeitrag ist 49 € pro Monat. Das steht so im Vertrag.",
    );
  });

  it("sanitizes a link that arrives split across two deltas", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        { content: "Das steht in [den Kita-" },
        { content: "Brief](https://example.org/brief)." },
      ]),
    );

    const lines = await readNdjsonStream(
      await streamAgenticAnswer("Wo steht das?", [], {
        ...makeToolContext(),
        responseMode: "voice",
      }),
    );

    const spoken = lines
      .filter((line) => line.type === "text")
      .map((line) => line.content)
      .join("");
    expect(spoken).toBe("Das steht in den Kita-Brief.");
    expect(spoken).not.toContain("https://");
  });

  it("leaves Markdown intact for the written answer", async () => {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([{ content: "Der Grundbeitrag ist **49 €** pro Monat." }]),
    );

    const lines = await readNdjsonStream(
      await streamAgenticAnswer("Was kostet die Mitgliedschaft?", [], makeToolContext()),
    );

    const written = lines
      .filter((line) => line.type === "text")
      .map((line) => line.content)
      .join("");
    expect(written).toBe("Der Grundbeitrag ist **49 €** pro Monat.");
  });
});

// ---------------------------------------------------------------------------
// Sources shown under an answer
// ---------------------------------------------------------------------------

describe("streamAgenticAnswer — source list", () => {
  const passage: ChatSource = {
    document_id: "doc-1",
    title: "Kita-Brief",
    excerpt: "Das Sommerfest beginnt um 15 Uhr.",
    score: 0.9,
    origin: "semantic",
  };

  async function sourcesFor(sources: ChatSource[]): Promise<ChatSource[]> {
    mockCreate.mockResolvedValueOnce(
      fakeOpenAIStream([
        { content: "Das Sommerfest beginnt um 15 Uhr, das steht im Kita-Brief." },
      ]),
    );
    const lines = await readNdjsonStream(
      await streamAgenticAnswer("Wann ist das Sommerfest?", [], makeToolContext(sources)),
    );
    return lines.find((line) => line.type === "sources")?.sources as ChatSource[];
  }

  it("drops graph rows and generated questions while a real passage remains", async () => {
    const shown = await sourcesFor([
      passage,
      {
        document_id: "doc-2",
        title: "Kita-Brief",
        excerpt: "Person: Emma",
        score: 0.8,
        origin: "graph",
      },
      {
        document_id: "doc-3",
        title: "Elternbrief",
        excerpt: "Wann beginnt das Sommerfest?",
        score: 0.7,
        origin: "semantic",
      },
    ]);

    expect(shown).toEqual([passage]);
  });

  it("shows the same passage once", async () => {
    const shown = await sourcesFor([passage, { ...passage }]);
    expect(shown).toEqual([passage]);
  });

  it("keeps a graph row when the answer rests on nothing else", async () => {
    const graphOnly: ChatSource = {
      document_id: "doc-2",
      title: "Kita-Brief",
      excerpt: "Person: Emma",
      score: 0.8,
      origin: "graph",
    };
    expect(await sourcesFor([graphOnly])).toEqual([graphOnly]);
  });
});
