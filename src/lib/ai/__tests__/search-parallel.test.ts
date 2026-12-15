import { afterEach, expect, it, vi } from "vitest";
import { semanticSearch, clearQueryEmbeddingCache } from "../search";
import { generateEmbeddings } from "../embeddings";

const { variants } = vi.hoisted(() => ({ variants: vi.fn() }));
vi.mock("openai", () => ({ default: class { responses = { create: variants }; } }));
vi.mock("../embeddings", () => ({
  generateQueryEmbedding: async () => [1],
  generateEmbeddings: vi.fn(async () => [[2]]),
  embeddingToVectorString: (vector: number[]) => JSON.stringify(vector),
}));

afterEach(() => {
  clearQueryEmbeddingCache();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

const row = { document_id: "one", title: "Test", chunk_text: "Example", score: 0.9 };
const client = (rpc: ReturnType<typeof vi.fn>) => ({ rpc }) as unknown as Parameters<typeof semanticSearch>[0];

it("starts the main lookup while alternative queries are still being prepared", async () => {
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  const rpc = vi.fn(async () => ({ data: [row] }));
  let release!: () => void;
  variants.mockReturnValueOnce(new Promise(resolve => {
    release = () => resolve({ output_text: "V1: Alternative" });
  }));
  const search = semanticSearch(client(rpc), "Test", "family");
  try {
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledTimes(1), { timeout: 500 });
  } finally {
    release();
    await search;
  }
  expect(rpc).toHaveBeenCalledTimes(2);
});

it("keeps the original result if optional embeddings fail", async () => {
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  variants.mockResolvedValueOnce({ output_text: "V1: Alternative" });
  vi.mocked(generateEmbeddings).mockRejectedValueOnce(new Error("timeout"));
  const rpc = vi.fn(async () => ({ data: [row] }));
  expect(await semanticSearch(client(rpc), "Test", "family")).toMatchObject([row]);
});

it("does not mask the failure of the main query", async () => {
  const rpc = vi.fn(async () => ({ error: { message: "failed" } }));
  await expect(semanticSearch(client(rpc), "Test", "family", { expand: false })).rejects.toThrow("Semantische Suche");
  expect(variants).not.toHaveBeenCalled();
});
