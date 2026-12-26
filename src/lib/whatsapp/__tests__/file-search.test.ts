// @vitest-environment node
import { expect, it, vi } from "vitest";
import { fileSearchTerm, searchFiles } from "../file-search";

it("extracts a literal search term from typed and dictated requests", () => {
  expect(fileSearchTerm("Suche in meinen Dateien nach Elternabend.")).toBe("Elternabend");
  expect(fileSearchTerm("Finde Dokumente mit „Schulausflug“")).toBe("Schulausflug");
  expect(fileSearchTerm("Was steht im Brief?")).toBeUndefined();
});

it("cancels a stalled database call without logging the search term", async () => {
  const slow = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(slow.signal);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    const query = {
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      abortSignal: (signal: AbortSignal) => ({
        maybeSingle: () => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
      }),
    };
    const pending = searchFiles({ from: () => query } as never, { id: 1, binding: "test", lease: "test" },
      { actor: "actor", family: "family" }, "Elternabend");
    slow.abort();
    expect((await pending).text).toContain("nicht alle Dateien");
    expect(timeout).toHaveBeenCalledWith(15000);
    expect(warn).toHaveBeenCalledExactlyOnceWith("whatsapp.search_failed", { timeout: true });
  } finally { vi.restoreAllMocks(); }
});

vi.mock("@/lib/ai/embeddings", () => ({
  generateQueryEmbedding: vi.fn(async () => [0.2, 0.8]),
  embeddingToVectorString: (vector: number[]) => JSON.stringify(vector),
}));

const job = { id: 8, binding: "binding", lease: "claim" };
const owner = { actor: "actor", family: "family", scopes: ["tasks.read"] };
const excerpt = "Die Überweisung für die Schulfahrt ist bis 12. Mai fällig.";

function fixture(authorized = true) {
  const from = vi.fn((table: string) => {
    expect(table).toBe("user_consents");
    return { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), abortSignal: vi.fn().mockReturnThis(),
      maybeSingle: async () => ({ data: { ai_data_sharing: "granted" } }) };
  });
  const rpc = vi.fn((name: string, args: Record<string, unknown>) => ({
    abortSignal: async () => {
      if (name === "wa_document_matches") {
        expect(args).toMatchObject({ personal: true, job: job.id, claim: job.lease });
        return { data: args.query_vector || args.needle === "Schulfahrt"
          ? [{ document_id: "old-upload", excerpt, score: 0.82, page_no: 7 }] : [] };
      }
      return { data: name === "wa_open_upload" ? authorized : true };
    },
  }));
  return { client: { from, rpc } as unknown as Parameters<typeof searchFiles>[0], rpc };
}

it("searches the durable upload index and opens an answerable reference", async () => {
  const { client, rpc } = fixture();
  const result = await searchFiles(client, job, owner, "Klassenfahrt bezahlen");
  expect(result.fileRef).toBe("old-upload");
  expect(result.text).toContain(excerpt);
  expect(result.text).toContain("Seite 7");
  expect(rpc).toHaveBeenLastCalledWith("wa_open_upload", { job: 8, claim: "claim", doc: "old-upload" });
});

it("uses exact results without a provider call and withholds quotes on revocation", async () => {
  const { client, rpc } = fixture(false);
  const result = await searchFiles(client, job, owner, "Schulfahrt");
  expect(rpc).toHaveBeenCalledTimes(2);
  expect(result.text).not.toContain(excerpt);
  expect(result.fileRef).toBeUndefined();
});

it("keeps literal search available during an embedding outage", async () => {
  const { generateQueryEmbedding } = await import("@/lib/ai/embeddings");
  vi.mocked(generateQueryEmbedding).mockRejectedValueOnce(Error("offline"));
  const { client } = fixture();
  expect((await searchFiles(client, job, owner, "Klassenfahrt")).fileRef).toBeUndefined();
  expect((await searchFiles(client, job, owner, "Schulfahrt")).text).toContain(excerpt);
});
