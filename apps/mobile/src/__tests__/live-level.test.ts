import { liveLevel } from "../lib/live-level";

it("separates the microphone from received speech and ignores non-audio data", () => {
  const stats = new Map([
    ["me", { type: "media-source", kind: "audio", audioLevel: 0.04 }],
    ["them", { type: "inbound-rtp", kind: "audio", audioLevel: 0.8 }],
    ["bad", { type: "media-source", kind: "video", audioLevel: 1 }],
  ]);
  expect(liveLevel(stats, false)).toBeCloseTo(0.36);
  expect(liveLevel(stats, true)).toBe(1);
  expect(liveLevel(undefined, true)).toBe(0);
});
