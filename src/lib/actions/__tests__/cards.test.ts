import { expect, it, vi } from "vitest";
import { restoreTaskCards, retireTaskCard } from "@ordilo/chat-contract";

it("restores only pending task confirmations and leaves legacy cards intact", async () => {
  const actions = ["pending", "completed", "expired", "rejected", "conflict", "missing"]
    .map(state => ({ id: "task-v2:" + state, state: "ready" }));
  actions.push({ id: "legacy", state: "ready" });
  await restoreTaskCards([{ actions }], async state => state === "missing" ? null : { state });
  expect(actions.map(a => a.state)).toEqual([
    "ready", "confirmed", "dismissed", "dismissed", "dismissed", "dismissed", "ready",
  ]);
});

it("requires a retired proposal before starting adjustment", async () => {
  const reject = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ state: "rejected" });
  expect(await retireTaskCard("task-v2:id", reject)).toBe(false);
  expect(await retireTaskCard("task-v2:id", reject)).toBe(true);
  expect(reject).toHaveBeenCalledWith("task-v2:id", "reject");
});
