// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { cardCopy, fillCopy } from "../card-copy";

vi.mock("@/lib/analytics/api-usage", async () => (await import("@/lib/ai/evals/live-fetch")).liveUsage());
describe.runIf(process.env.ORDILO_APPOINTMENT_COPY_MODEL === "1")("verified appointment labels", () => {
  it.each(["en", "es", "fr"])("keeps all preview actions distinct in %s", async language => {
    const { labels, locale } = await cardCopy("appointment", language, "synthetic");
    expect(locale).toBe(language);
    expect(new Set([labels.create, labels.move, labels.delete, labels.cancel]).size).toBe(4);
    expect(labels.askMove).not.toContain("Soll ich");
    const text = fillCopy(labels.askMove, { title: "Luna", previous: "10:00", when: "14:00" });
    for (const literal of ["Luna", "10:00", "14:00"]) expect(text).toContain(literal);
  }, 25000);
});
