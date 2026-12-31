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

it.runIf(process.env.ORDILO_SOURCE_MODEL === "1")("distinguishes notes from live household records", async () => {
  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.startsWith("placeholder")) throw Error("Missing model key");
  for (const [current, expected, localRecall] of [
    ["Wo hatten wir den Ersatzschlüssel hingelegt?", "familyNotes"],
    ["Wo hatten wir den Ersatzschlüssel hingelegt?", "lookup", true],
    ["Where did we put the travel charger?", "lookup", true],
    ["Según nuestra nota familiar, ¿dónde está el cargador?", "familyNotes", true],
    ["Sind im Vorratsschrank noch Linsen da?", "lookup"],
    ["Who is getting the lentils on the grocery list?", "lookup"],
    ["Was steht in den abgelegten Unterlagen zum Schwimmkurs?", "lookup"],
    ["Est-ce qu’on a gardé le courrier de la crèche ?", "lookup"],
    ["Welche Farbe hatten wir uns als Lieblingsfarbe gemerkt?", "familyNotes"],
  ] as const) {
    const turn = await interpret({
      current, style: "Antworte kurz.", pending: false, hasPrivateContext: false, familyTools: true,
      sharedNotes: true, localRecall, lookupSources: ["documents", "shopping", "pantry", "calendar"],
    }, AbortSignal.timeout(18000));
    expect(turn.mode).toBe(expected);
    if (expected === "lookup") {
      expect(turn.profile).toBeUndefined();
      expect(turn.overview).toBeUndefined();
    }
  }
}, 135000);
