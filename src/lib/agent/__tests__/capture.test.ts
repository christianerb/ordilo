// @vitest-environment node
import { expect, it, vi } from "vitest";
import { capturePreview, captureRequest, renderCapture } from "../capture";
import { shouldStageLearning } from "@/lib/whatsapp/worker";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));

const input = "Auf Geld warten. Montag zum Arzt. Brot kaufen!";
const parts = [
  { category: "Warten auf", quote: "Auf Geld warten." },
  { category: "Termine", quote: "Montag zum Arzt." },
  { category: "Aufgaben", quote: "Brot kaufen!" },
];

it("sorts text and speech without staging household learning or writes", async () => {
  const text = "Mach meinen Kopf frei. " + input;
  expect(captureRequest(text)).toBe(input);
  expect(captureRequest("Sortier meine Gedanken: " + input)).toBe(input);
  expect(captureRequest("Wie mache ich meinen Kopf frei?")).toBeUndefined();
  expect(shouldStageLearning({ binding: "b" }, { command: "text", text }, {})).toBe(false);
  expect(shouldStageLearning({ binding: "b" }, { command: "other" }, {}, text)).toBe(false);
  create.mockResolvedValueOnce({ output_text: JSON.stringify({ parts }) });
  const result = await capturePreview("actor", input);
  expect(result).toMatch(/Aufgaben.*Brot.*Termine.*Montag.*Warten auf.*Geld.*nichts eingetragen/s);
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ store: false, input }));
});

it("rejects invented, omitted, reordered or rephrased content", () => {
  for (const bad of [parts.slice(1), [...parts].reverse(), [...parts, parts[0]], [{}], []])
    expect(renderCapture(input, { parts: bad })).toBeUndefined();
  expect(renderCapture(input.replace("Montag", "nicht Montag"), { parts })).toBeUndefined();
});

it("fails closed and explains how to start", async () => {
  create.mockClear();
  expect(await capturePreview("actor", "")).toContain("derselben Nachricht");
  expect(create).not.toHaveBeenCalled();
  create.mockRejectedValueOnce(Error("private"));
  expect(await capturePreview("actor", input)).toContain("nicht vollständig");
});
