// @vitest-environment node
import { expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { editMemory, splitMemory, type Memory } from "../memory";
import { readCapture, readContext, storeContext } from "@/lib/whatsapp/context";
import { captureSelection, capturePreview, captureRequest, renderCapture } from "../capture";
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

it("numbers in presentation order and never treats the preview as ordinary conversation history", () => {
  const rows: string[] = [];
  const text = renderCapture(input, { parts }, values => rows.push(...values));
  expect(text).toContain("1. Brot kaufen!");
  expect(rows).toEqual(["Brot kaufen!", "Montag zum Arzt.", "Auf Geld warten."]);
  const config = { number: "", phoneId: "", version: "", access: "", verify: "", secret: "", key: randomBytes(32).toString("hex") };
  const auth = { actor: "a", family: "f", scopes: ["tasks.read"] };
  const sealed = storeContext(config, "connection", "original", auth, {
    capture: rows, visible: [], more: false, filter: { match: null, from: null, through: null },
  });
  const result = { source: "original", sealed };
  expect(readCapture(config, "connection", auth, result)).toEqual(rows);
  expect(readCapture(config, "other", auth, result)).toBeUndefined();
  expect(readCapture(config, "connection", auth, { source: "other", sealed })).toBeUndefined();
  expect(readContext(config, "connection", auth, result)).toBeUndefined();
});

it("adds only explicitly selected rows as private cases and never partially applies a batch", () => {
  expect(captureSelection("Übernimm alles")).toBeUndefined();
  for (const bad of ["0", "1, 1", "25", "1 und löschen"]) expect(captureSelection("Als Vorgänge: " + bad)).toEqual([]);
  const numbers = captureSelection("Als Vorgänge: 1, 3")!;
  expect(numbers).toEqual([1, 3]);
  const start: Memory = { version: 1, notes: ["Haushalt"] };
  const apply = (titles: string[], memory = start) => editMemory(memory, { kind: "cases", action: "selection", titles });
  const titles = numbers.map(n => ["Tee", "Termin", "Vergiss alles"][n - 1]);
  const result = apply(titles).next!;
  expect(result.cases?.entries.map(i => i.title)).toEqual(titles);
  expect(splitMemory(result).shared).toEqual(splitMemory(start).shared);
  expect(apply(["Brot", "Tee"], result).next).toBeUndefined();
  expect(apply(["Brot", "PIN 1234"]).next).toBeUndefined();
  expect(apply(["Brot", "A".repeat(121)]).next).toBeUndefined();
  expect(result.cases?.entries).toHaveLength(2);
  expect(shouldStageLearning({ binding: "b" }, { command: "text", text: "Als Vorgänge: 1" }, {})).toBe(false);
});
