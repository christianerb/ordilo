// @vitest-environment node
import { expect, it, vi } from "vitest";
import { temporaryAnswer, temporaryRequest } from "../temporary";
import { shouldStageLearning } from "@/lib/whatsapp/worker";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));

it("honors negative memory instructions before text and voice learning", () => {
  for (const text of ["Bitte nicht merken: Mein Hund ist krank.", "Mein Hund ist krank. Das bitte nicht speichern!", "Ohne Gedächtnis: Mein Hund ist krank."]) {
    expect(temporaryRequest(text)).toContain("Mein Hund ist krank.");
    expect(shouldStageLearning({ binding: "b" }, { command: "text", text }, {})).toBe(false);
    expect(shouldStageLearning({ binding: "b" }, { command: "other", voice: { id: "1", mime_type: "audio/ogg", sha256: "a".repeat(64) } }, {}, text)).toBe(false);
  }
  expect(temporaryRequest("Bitte merken: A")).toBeUndefined();
});

it("uses a single isolated request with no tools or conversation and never retries on failure", async () => {
  create.mockResolvedValueOnce({ status: "completed", output_text: "Vorschlag" });
  expect(await temporaryAnswer("actor", "Wie formuliere ich das?")).toContain("Vorschlag");
  const call = create.mock.calls[0][0];
  expect(call).toMatchObject({ store: false, input: "Wie formuliere ich das?" });
  expect(call).not.toHaveProperty("tools");
  expect(call).not.toHaveProperty("previous_response_id");
  create.mockRejectedValueOnce(Error("private"));
  const release = vi.fn();
  expect(await temporaryAnswer("actor", "Hallo", release)).toContain("nicht beantworten");
  expect(await temporaryAnswer("actor", "")).toContain("Frühere Einträge bleiben");
  expect(release).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledTimes(2);
});
