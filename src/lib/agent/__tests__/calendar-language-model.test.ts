// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { converse } from "../assistant";

vi.mock("@/lib/analytics/api-usage", async () => (await import("@/lib/ai/evals/live-fetch")).liveUsage());

const ask = (text: string) => converse({
  actor: "synthetic", received: "2026-12-16T12:00:00Z", text, allowCalendarProposal: true,
  reads: { list: async () => ({ tasks: [], nextOffset: null }), get: async () => null },
  profile: { revision: null, preferences: { short: undefined, emojis: undefined, home: undefined } },
});

describe.runIf(process.env.ORDILO_CALENDAR_LANGUAGE_MODEL === "1")("short calendar requests", () => {
  it.each([
    ["Termin Zahnarzt morgen 15 Uhr", "15:00"],
    ["Termin Zahnarzt um 15 Uhr morgen", "15:00"],
    ["Termin Zahnarzt morgen um 15 Uhr bitte", "15:00"],
    ["Termin Zahnarzt morgen nicht um 15, sondern um 16 Uhr, bitte eintragen", "16:00"],
    ["Add the dentist tomorrow at four, sorry, make that five in the afternoon", "17:00"],
    ["Termin Zahnarzt mañana a las tres de la tarde, apúntalo", "15:00"],
    ["Book a dentist appointment for tomorrow at half past three in the afternoon", "15:30"],
  ])("separates the time from the title for %s", async (text, start) => {
    const result = await ask(text);
    expect(result?.calendarOffer, JSON.stringify(result)).toMatchObject({ day: "2026-12-17", action: "create", start });
    expect(result?.calendarOffer?.title).not.toMatch(/\d|morgen|mañana|tomorrow|bitte/iu);
  }, 60000);

  it("moves an existing appointment only when requested, using its new start", async () => {
    const result = await ask("Verschieb den eingetragenen Zahnarzttermin morgen von 15 Uhr auf 16 Uhr.");
    expect(result?.calendarOffer, JSON.stringify(result)).toMatchObject({
      action: "move", day: "2026-12-17", start: "16:00", end: null,
    });
  }, 60000);

  it("preserves the corrected time even when a short update is interpreted as a report", async () => {
    const result = await ask("Termin Zahnarzt morgen nicht um 15, sondern um 16 Uhr");
    if (result?.calendarOffer) expect(result.calendarOffer.start).toBe("16:00");
    else expect(result?.text).toMatch(/\b16(?:[:.]00)?\b/u);
  }, 60000);

  it.each(["Termin Zahnarzt doch nicht morgen", "Termin Zahnarzt morgen? Bitte nichts eintragen.",
    "Don't schedule the dentist appointment for tomorrow after all."])(
    "does not create an appointment on withdrawal: %s", async text => {
      const result = await ask(text);
      expect(result).toBeDefined();
      expect(result?.calendarOffer?.action).not.toBe("create");
    }, 60000);
});
