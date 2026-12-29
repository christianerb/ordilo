import { afterEach, expect, it, vi } from "vitest";
import { familyCopy } from "../family-copy";
import type { Focus } from "../family-focus";
import { cardCopy } from "../card-copy";

vi.mock("../card-copy", async importOriginal => ({
  ...await importOriginal<typeof import("../card-copy")>(),
  cardCopy: vi.fn(async () => ({ locale: "fr", labels: { school: "{name} fréquente {school}." } })),
}));

const focus: Focus = { field: "birthday", person: "jana", graph: "a".repeat(64), memory: null, language: "es" };
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

it("renders dates, age and weekly wall times locally without a translation request", async () => {
  expect(await familyCopy("Jana hat am 29.02.2020 Geburtstag.", focus)).toBe("Jana nació el 29 de febrero de 2020.");
  expect(await familyCopy("Jana ist 1 Jahr alt.", { ...focus, field: "age" })).toBe("Jana tiene 1 año.");
  const routine = { ...focus, field: "routine" as const, language: "en-GB" };
  expect(await familyCopy("Jana hat sonntags um 17:30 Uhr Reiten.", routine))
    .toBe("Jana · Horse riding every Sunday at 17:30.");
  expect(cardCopy).not.toHaveBeenCalled();
});

it("passes only static catalog identifiers to the translator and never spends on a local follow-up", async () => {
  const school = { ...focus, field: "school" as const, language: "fr" };
  const input = "Jana besucht die Rosenschule.";
  expect(await familyCopy(input, school, "actor")).toBe("Jana fréquente Rosenschule.");
  expect(await familyCopy(input, school)).toBe("Jana fréquente Rosenschule.");
  expect(vi.mocked(cardCopy).mock.calls).toEqual([["family", "fr", "actor"], ["family", "fr", undefined]]);
});

it("preserves uncertainty, different subjects, invalid dates and disabled translations", async () => {
  const birthday = "Jana hat am 29.02.2020 Geburtstag.";
  for (const text of ["Wen meinst du?", "Jana hat am 31.02.2020 Geburtstag.", birthday + "\nNoch eine Angabe.",
    "Edith hat am 29.02.2020 Geburtstag."]) expect(await familyCopy(text, focus)).toBe(text);
  expect(await familyCopy(birthday, { ...focus, gap: true })).toBe(birthday);
  vi.stubEnv("ORDILO_TRANSLATE_CARDS", "0");
  expect(await familyCopy(birthday, focus)).toBe(birthday);
  expect(cardCopy).not.toHaveBeenCalled();
});

it("varies presentation by the requested intent while keeping the local reader in control", async () => {
  const subject = { ...focus, field: "school" as const, language: "en" };
  const text = "Jana besucht die Rosenschule.";
  expect(await familyCopy(text, subject, "actor", "brief")).toBe("Rosenschule");
  expect(await familyCopy(text, subject, "actor", "verify")).toBe(
    "Jana attends Rosenschule. I can’t independently verify whether this is still current.");
  expect(await familyCopy("Jana hat am 29.02.2020 Geburtstag.", focus, "actor", "brief")).toBe("29 de febrero de 2020");
  expect(await familyCopy(text, { ...subject, person: "anna" }, "actor", "brief")).toBe(text);
  expect(await familyCopy(text + " Oder doch nicht?", subject, "actor", "brief")).toBe(text + " Oder doch nicht?");
  expect(cardCopy).not.toHaveBeenCalled();
});

it("localizes only a verified gap for the same subject without exposing the name", async () => {
  const gap = { ...focus, field: "school" as const, gap: true };
  const text = "Welche Schule Jana besucht, weiß ich nicht.";
  expect(await familyCopy(text, gap, "actor", "brief")).toBe("No sé a qué escuela va Jana.");
  expect(await familyCopy(text, { ...gap, person: "anna" }, "actor", "verify")).toBe(text);
  expect(await familyCopy(text + " Warum?", gap)).toBe(text + " Warum?");
  expect(cardCopy).not.toHaveBeenCalled();
});

it("qualifies a learned school only for a matching verified member", async () => {
  const subject = { ...focus, field: "school" as const, display: "Jana", language: "en",
    evidence: { kind: "school" as const, member: "f00958c6-c1ba-457b-973a-79428722d038" } };
  const school = "Birkenschule.";
  expect(await familyCopy(school, subject, "actor", "verify")).toBe(
    "Birkenschule. I can’t independently verify whether this is still current.");
  expect(await familyCopy(school, subject, "actor", "brief")).toBe(school);
  for (const mismatch of [{ display: "Anna" }, { evidence: undefined }, { gap: true }, { institution: "kita" as const }])
    expect(await familyCopy(school, { ...subject, ...mismatch }, "actor", "verify")).toBe(school);
  expect(await familyCopy("Welche Schule?", subject, "actor", "verify")).toBe("Welche Schule?");
  expect(cardCopy).not.toHaveBeenCalled();
});
