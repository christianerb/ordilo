import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useUploadQueue } from "../use-upload-queue";

vi.mock("@/lib/ai/consent-context", () => ({ useAiConsent: () => ({ ensureAiConsent: async () => true }) }));
vi.mock("@/lib/image-compress", () => ({ prepareImageForUpload: async (file: File) => file }));
vi.mock("@/lib/upload", () => ({ uploadFile: async () => ({ document_id: "doc", server_pipeline: true }) }));

afterEach(() => vi.useRealTimers());

it.each([true, false])("cleans up upload timers when disposed: %s", async dispose => {
  vi.useFakeTimers();
  const refresh = vi.fn(async () => {});
  const { result, unmount } = renderHook(() => useUploadQueue({
    ensureFamilyId: async () => "family", familyIdRef: { current: "family" },
    fetchDocumentsRef: { current: refresh }, fetchDocumentByIdRef: { current: async () => null },
    documentsLoadedRef: { current: true }, triggeredAnalysisRef: { current: new Set<string>() },
    serverPipelineRef: { current: new Set<string>() },
  }));
  await act(() => result.current.handleFileUpload(new File(["test"], "test.pdf", { type: "application/pdf" })));
  expect(refresh).toHaveBeenCalledOnce();
  expect(result.current.uploads[0].phase).toBe("processing");
  if (dispose) unmount();
  act(() => { vi.advanceTimersByTime(1600); });
  expect(refresh).toHaveBeenCalledTimes(dispose ? 1 : 2);
  if (!dispose) expect(result.current.uploads).toEqual([]);
});
