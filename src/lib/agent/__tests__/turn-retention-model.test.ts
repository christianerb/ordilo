// @vitest-environment node
import { expect, it, vi } from "vitest";
import { interpret } from "../turn";

vi.mock("@/lib/analytics/api-usage", () => ({
  meteredOpenAIFetch: (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (String(url) !== "https://api.openai.com/v1/responses" || body.store !== false || body.tools)
      throw Error("Unexpected request");
    return fetch(url, { ...init, redirect: "error" });
  },
}));

it.runIf(process.env.ORDILO_RETENTION_MODEL === "1")("distinguishes an ordinary follow-up from explicit non-retention", async () => {
  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.startsWith("placeholder")) throw Error("Missing model key");
  const input = {
    style: "Antworte kurz.", pending: false, hasPrivateContext: false,
    previous: { question: "Was kann ich aus Papier machen?", answer: "Ein kleines Segelboot." },
  };
  const question = "Wie falte ich das?";
  for (const [current, expected] of [[question, "conversation"], [question + " Bitte diesen Austausch nicht behalten.", "once"]]) {
    const turn = await interpret({ ...input, current }, AbortSignal.timeout(18000));
    expect(turn.retention).toBe(expected);
    expect(["talk", "reason"]).toContain(turn.mode);
  }
}, 40000);
