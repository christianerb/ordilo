// @vitest-environment node
import { expect, it, vi } from "vitest";
import { converse } from "../assistant";
import { runLoop } from "../loop";

vi.mock("../loop", () => ({ runLoop: vi.fn() }));

async function followUp(before: string, received: string) {
  vi.mocked(runLoop).mockResolvedValueOnce({ kind: "answer", text: "OK" });
  await converse({
    actor: "synthetic", received, text: "¿Y cuánto falta?",
    previous: { question: "On part demain à six heures.", answer: "D’accord.", revision: null, received: before },
    profile: { revision: null, preferences: { home: undefined, short: true, emojis: false } },
    reads: { list: vi.fn(), get: vi.fn() },
  });
  return vi.mocked(runLoop).mock.calls.at(-1)![1];
}

it.each([
  ["2026-12-31T22:59:40Z", "2026-12-31T23:00:15Z", "2026-12-31 23:59:40 GMT+01:00", "00:00:15 GMT+01:00"],
  ["2027-03-28T00:59:40Z", "2027-03-28T01:00:15Z", "2027-03-28 01:59:40 GMT+01:00", "03:00:15 GMT+02:00"],
  ["2027-10-31T00:59:40Z", "2027-10-31T01:00:15Z", "2027-10-31 02:59:40 GMT+02:00", "02:00:15 GMT+01:00"],
])("distinguishes the two message clocks across %s", async (before, received, previousAt, clock) => {
  const request = await followUp(before, received);
  for (const payload of [request.conversation, JSON.parse(request.message)]) {
    expect(payload).toMatchObject({ previousAt, currentAt: expect.stringContaining(clock) });
  }
});

it.each(["2027-03-28T00:30:00Z", "2027-03-28T01:00:01Z"])(
  "omits both the question and its clock outside the permitted window (%s)", async before => {
    const request = await followUp(before, "2027-03-28T01:00:00Z");
    for (const payload of [request.conversation, JSON.parse(request.message)]) {
      expect(payload.previous).toBeUndefined();
      expect(payload.previousAt).toBeUndefined();
    }
  },
);
