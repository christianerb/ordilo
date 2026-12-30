// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { converse } from "../assistant";
import { runLoop } from "../loop";

vi.mock("../loop", () => ({ runLoop: vi.fn() }));
afterEach(() => vi.mocked(runLoop).mockReset());

const received = "2026-12-17T22:59:30Z";
const days = ["heute", "morgen"] as const;

async function handoff(text: string) {
  const reads = { list: vi.fn(), get: vi.fn() };
  vi.mocked(runLoop).mockResolvedValueOnce({ kind: "answer", text: "…" });
  await converse({ actor:"actor", received, text, voiceNote:true, reads, profile: { preferences: { short: undefined, emojis: undefined, home: undefined }, revision: null } });
  expect(runLoop).toHaveBeenCalledOnce();
  expect(vi.mocked(runLoop).mock.calls[0][1].conversation).toMatchObject({ current:text, voice:true });
  expect(reads.list).not.toHaveBeenCalled();
  expect(reads.get).not.toHaveBeenCalled();
}

for (const prefix of ["", "Hey Ordilo, ", "Hallo, Ordilo, ", "Bitte "]) {
  for (const suffix of [".", ". Danke!", ", danke dir!", "! Vielen Dank."]) {
    describe(JSON.stringify({ prefix, suffix }), () => {
      const speak = (message: string) => handoff(prefix + message + suffix);
      for (const day of days) {
        it.each(["Offene Aufgaben", "Zeig mir bitte die offenen Aufgaben", "Kannst du mir unsere offenen Aufgaben"])
        ("preserves the list request for " + day + " with %s", request =>
          speak(request + " für " + day + (request.startsWith("Kannst") ? " zeigen" : "")));
        it.each(["um 15 Uhr das Paket holen", "um 07:30 Brot kaufen", "Oma anrufen", "Zwei Bücher lesen"])
        ("preserves the entire clause for " + day + " with %s", title =>
          speak("Leg mir bitte eine Aufgabe für " + day + " an, " + title));
      }
      it.each(["zehn Minuten", "einer Stunde", "zwei Stunden", "fünf Minuten"])(
        "passes the original duration %s", duration => speak("Erinnere mich in " + duration + " an zwei Bücher"));
      it.each(["nicht", "aber erst morgen", "und recherchiere", "oder später"])(
        "keeps the modifier %s", extra => speak("Leg mir eine Aufgabe für heute an, " + extra + " Brot kaufen"));
    });
  }
}
