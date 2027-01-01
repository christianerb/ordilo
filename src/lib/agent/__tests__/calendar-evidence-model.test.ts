// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { readTimeEvidence } from "../calendar-evidence";

vi.mock("@/lib/analytics/api-usage", async () => (await import("@/lib/ai/evals/live-fetch")).liveUsage());

describe.runIf(process.env.ORDILO_APPOINTMENT_TIME_MODEL === "1")("appointment time without web content", () => {
  it.each([
    ["Trag das für morgen um drei nachmittags ein", "15:00"],
    ["Meet me tomorrow at 3 pm", "15:00"],
    ["Ajoute le rendez-vous à 15 h demain", "15:00"],
    ["Apúntalo a las tres de la tarde", "15:00"],
    ["Nachmittags um halb vier zum Sport", "15:30"],
    ["Trag das für morgen 15.30 Uhr ein", "15:30"],
    ["Rendez-vous à 14 h, pardon, à 15 h", "15:00"],
  ])("verifies %s", async (text, start) => {
    expect(await readTimeEvidence("synthetic", text, [])).toEqual({ start, end: null });
  }, 30000);

  it.each(["Parkweg 15–17", "The park opens from 9 am to 5 pm.", "Wie ist die Adresse?"])(
    "distinguishes unrelated times and numbers in %s", async text => {
      expect(await readTimeEvidence("synthetic", text, [])).toBeNull();
    }, 30000);
  it("does not reuse a superseded range", async () => {
    expect(await readTimeEvidence("synthetic", "Von drei bis fünf am Nachmittag", ["Cambio de planes, ya no."]))
      .toBe("uncertain");
  }, 30000);
});
