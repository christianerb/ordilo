// @vitest-environment node
import { expect, it, vi } from "vitest";
import { onceWish, temporaryAnswer, temporaryRequest } from "../temporary";
import { shouldStageLearning } from "@/lib/whatsapp/worker";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));

it("honors negative memory instructions before text and voice learning", () => {
  for (const text of ["Bitte nicht merken: Mein Hund ist krank.", "Mein Hund ist krank. Das bitte nicht speichern!", "Ohne Gedächtnis: Mein Hund ist krank."]) {
    expect(temporaryRequest(text)).toContain("Mein Hund ist krank.");
    expect(shouldStageLearning({ binding: "b" }, { command: "text", text }, {})).toBe(false);
    expect(shouldStageLearning({ binding: "b" }, { command: "other", voice: { id: "1", mime_type: "audio/ogg", sha256: "a".repeat(64) } }, {}, text)).toBe(false);
  }
  const question = "Was soll ich nicht speichern, wenn ich den PC abgebe?";
  expect(temporaryRequest(question)).toBe(question);
  expect(temporaryRequest("Bitte merken: A")).toBeUndefined();
});

it("recognizes a wish not to remember in common wordings", () => {
  for (const text of [
    "Was steht im Brief? Merk dir das bitte nicht.",
    "Vergiss das.", "Vergiss das bitte!", "vergesse das",
    "nichts davon merken", "Speichere das nicht", "Schreib das nicht auf",
    "Bitte nicht merken", "please don't remember this", "no me lo recuerdes",
    "no me recuerdes esto", "no recuerdes esto", "no memorices esto",
  ])
    expect(onceWish(text)).toBe(true);
  // Over-matching only withholds context, so keep the known gap out of scope.
  for (const text of [
    "Was steht im Brief?", "Vergiss das nicht!",
    "Merk dir das bitte, falls ich es nicht schaffe",
    "Speichere das Dokument, nicht den Anhang",
  ])
    expect(onceWish(text)).toBe(false);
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
