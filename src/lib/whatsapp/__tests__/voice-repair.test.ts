// @vitest-environment node
import { expect, it, vi } from "vitest";
import { repairVoice, retryVoice, withGaps } from "../voice-repair";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));
vi.mock("@/lib/analytics/api-usage", () => ({
  withUsageScope: (_: unknown, run: () => unknown) => run(),
}));

it("removes the uncertain occurrence only and declines partial or sensitive token streams", () => {
  const tokens = ["Non", " alle", " tre", ",", " alle", " tre"].map((token, i) => ({ token, logprob: i === 5 ? -7 : 0 }));
  expect(withGaps("Non alle tre, alle tre", tokens, -3)).toBe("Non alle tre, alle […]");
  expect(withGaps("Non alle tre, alle tre", tokens.slice(1), -3)).toBeUndefined();
  expect(withGaps("a@b.de", [{ token: "a@", logprob: -8 }, { token: "b.de", logprob: 0 }], -3)).toBeUndefined();
  expect(withGaps("三", [{ token: "三", logprob: -8 }], -3)).toBeUndefined();
});

it("uses no tools or history and returns no executable plan", async () => {
  const release = vi.fn();
  const reply = "Je n’ai pas compris l’heure. Peux-tu redire ta demande avec l’heure ?";
  create.mockResolvedValueOnce({ status: "completed", output_text: JSON.stringify({ intent: "clarify", reply }) });
  expect(await repairVoice("actor", "À […] heures", release)).toBe(reply);
  const [request] = create.mock.calls[0];
  expect(request.store).toBe(false);
  expect(request.tools).toBeUndefined();
  expect(JSON.parse(request.input)).toEqual({ transcript: "À […] heures" });
  expect(release).not.toHaveBeenCalled();
  for (const data of [{ intent: "write", reply }, { intent: "listen", reply: "https://example.org" }]) {
    create.mockResolvedValueOnce({ status: "completed", output_text: JSON.stringify(data) });
    expect(await repairVoice("actor", "À […] heures", release)).toBe(retryVoice);
  }
  create.mockRejectedValueOnce(Error("offline"));
  expect(await repairVoice("actor", "À […] heures", release)).toBe(retryVoice);
  expect(release).toHaveBeenCalledTimes(3);
});
