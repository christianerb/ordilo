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
