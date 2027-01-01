// @vitest-environment node
import { expect, it } from "vitest";
import { editMemory, memoryCommand, mergeMemory, splitMemory, type Memory } from "../memory";
import { publicProfile } from "../conversation";

const base: Memory = { version: 1, notes: [] };
const send = (text: string, state = base) => editMemory(state, memoryCommand(text)!);
const saved = send("Abo: Musik 9,99 € monatlich").next!;
const both = send("Abo: Verein 120 Euro jährlich", saved).next!;

it("normalizes monthly and yearly amounts in cents, sorts by annual cost and compares without writing", () => {
  const overview = send("Was kosten meine Abos?", both);
  expect(overview.text).toMatch(/239,88.*19,99.*Verein.*Musik/s);
  expect(overview.next).toBeUndefined();
  const result = send("Was spare ich ohne Abo 1?", both);
  expect(result.text).toMatch(/120,00.*119,88.*nichts gekündigt/);
  expect(result.next).toBeUndefined();
  expect(send("Abo 1 kündigen", both).next).toBeUndefined();
  expect(send("Abo 1 aus der Liste entfernen", both).next?.cases?.costs?.entries.map(i => i.id)).toEqual([2]);
});

it("persists only on the current binding alongside cases and calendar rules", () => {
  const { personal, shared } = splitMemory(both);
  expect(mergeMemory(null, shared).cases).toBeUndefined();
  const restored = mergeMemory(personal, shared);
  const a = send("Wenn heute Yoga ist, erinnere mich an die Matte", restored).next!;
  const b = send("Warte auf: Antwort", a).next!;
  expect(send("Meine Abos", b).text).toContain("Verein");
  expect(JSON.stringify(publicProfile(b))).not.toContain("Verein");
  const c = send("Abo 1 Eintrag löschen", b).next!;
  expect(c.cases?.rules).toEqual(a.cases?.rules);
  expect(c.cases?.entries).toEqual(b.cases?.entries);
  expect(send("Vergiss alles", c).next).toBeUndefined();
});

it("rejects ambiguous prices, secrets, duplicates and overflows without partial edits", () => {
  for (const bad of ["Musik 4 € monatlich", "XY -1 € jährlich", "PIN 1234 1 € monatlich", "Club 12.000 € jährlich",
    "Kurs 0 € monatlich", "Test 3,345 € monatlich", "Club 35 $ jährlich"])
    expect(send("Abo: " + bad, both).next).toBeUndefined();
  let state = both;
  for (let n = 0; n < 10; n++) state = send("Abo: Kurs " + n + " 0,1 € monatlich", state).next!;
  expect(send("Abo: Mehr 1 € jährlich", state).next).toBeUndefined();
});
