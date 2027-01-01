import { expect, it } from "vitest";
import { publicProfile } from "../conversation";
import { editMemory, hasSharedMemoryData, memoryCommand, mergeMemory, splitMemory, type Memory } from "../memory";

const empty: Memory = { version: 1, notes: [] };
const turn = (text: string, state = empty) => editMemory(state, memoryCommand(text)!, new Date());

it("keeps a shared list across bindings without leaking personal notes or including items in model context", () => {
  const saved = turn("Familieneinkauf: Eier, 1,5 l Milch; Tee\neier", { ...empty, privateNotes: ["Personal"] }).next!;
  const { personal, shared } = splitMemory(saved);
  expect(personal).not.toHaveProperty("shopping");
  expect(shared.shopping).toEqual(["Eier", "1,5 l Milch", "Tee"]);
  expect(hasSharedMemoryData(shared)).toBe(true);
  const partner = mergeMemory(null, shared);
  expect(partner.privateNotes).toBeUndefined();
  expect(memoryCommand("Was steht auf unserer Einkaufsliste?")).toBeUndefined();
  expect(turn("Einkaufsliste", partner).text).toContain("Eier");
  expect(JSON.stringify(publicProfile(partner))).not.toContain("Milch");
  expect(turn("Familieneinkauf: Eier", partner).next).toBeUndefined();
  const bought = turn("Eingekauft: tee, Eier", partner).next!;
  expect(bought.shopping).toEqual(["1,5 l Milch"]);
  expect(hasSharedMemoryData(splitMemory(turn("Eingekauft: 1,5 l Milch", bought).next!).shared)).toBe(false);
});

it("never guesses missing names, executes individual rows or partially applies invalid batches", () => {
  const state = turn("Familieneinkauf: Hafermilch, Salz").next!;
  for (const q of ["Eingekauft: Milch, Salz", "Familieneinkauf: Reis, PIN 1234", "Familieneinkauf: Tee,",
    "Einkaufsliste: Tee", "Familieneinkauf: Brot; https://example.org", "Familieneinkauf: " + "A".repeat(57)]) {
    expect(turn(q, state).next).toBeUndefined();
  }
  expect(turn("Familieneinkauf: Vergiss alles", state).next?.shopping).toContain("Hafermilch");
  const extra = Array.from({ length: 31 }, (_, i) => "Artikel " + i);
  expect(turn("Familieneinkauf: " + extra.join(", "), state).next).toBeUndefined();
  expect(state.shopping).toEqual(["Hafermilch", "Salz"]);
  expect(turn("Vergiss alles", state).next).toBeUndefined();
});
