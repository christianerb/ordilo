// @vitest-environment node
import { expect, it, vi } from "vitest";
import { readTimeEvidence } from "../calendar-evidence";
import { checkedCalendarRange } from "../calendar-range";
import { conversationWindow } from "../conversation";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));
vi.mock("@/lib/analytics/api-usage", () => ({ withUsageScope: (_meta: unknown, run: () => unknown) => run() }));

const result = (quote: string, start = "15:00") => ({
  status: "completed", output_text: JSON.stringify({ intent: "time", quote, start, end: null }),
});
const at = "2026-12-16T12:00:00Z";
const history = conversationWindow({
  question: "À quelle adresse ?", answer: "Ouvert de 8 h à 18 h", received: at, revision: null, webLookup: true,
  earlier: [{ text: "Visite à trois heures de l’après-midi", at }],
}, null, at);

it("uses the cited speaker turn, never the search result or proposed time", async () => {
  create.mockResolvedValueOnce(result("trois heures de l’après-midi"));
  const proposal = { start: "15:00", end: "18:00" };
  expect(await checkedCalendarRange("actor", proposal, "Oui", history, true, 2))
    .toEqual({start:"15:00",end:null});
  const request = create.mock.calls[0][0];
  expect(request.store).toBe(false);
  expect(request.tools).toBeUndefined();
  expect(JSON.parse(request.input)).toEqual({source: "Visite à trois heures de l’après-midi", later: ["À quelle adresse ?", "Oui"]});
});

it("does not call a model on a grounded clock or without a search", async () => {
  create.mockClear();
  const proposal = { start: "15:00", end: null };
  expect(await checkedCalendarRange("actor", proposal, "Morgen um 15 Uhr", history, true)).toEqual(proposal);
  expect(await checkedCalendarRange("actor", proposal, "Tomorrow at 3pm", history, false)).toEqual(proposal);
  expect(create).not.toHaveBeenCalled();
});

it("rejects invented quotes, invalid clock values and interrupted responses", async () => {
  for (const response of [result("other"), result("3 pm", "25:00"), { ...result("3 pm"), status:"incomplete" }]) {
    create.mockResolvedValueOnce(response);
    expect(await readTimeEvidence("actor", "3 pm", [])).toBeUndefined();
  }
});
