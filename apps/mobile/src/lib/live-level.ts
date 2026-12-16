// Use WebRTC's level metadata only. Never copy or store microphone samples.
export function liveLevel(stats: unknown, remote: boolean): number {
  if (!(stats instanceof Map)) return 0;
  let peak = 0;
  for (const stat of stats.values()) {
    if (stat?.type !== (remote ? "inbound-rtp" : "media-source")) continue;
    if ((stat.kind ?? stat.mediaType) !== "audio") continue;
    if (Number.isFinite(stat.audioLevel)) peak = Math.max(peak, stat.audioLevel);
  }
  return Math.min(1, Math.sqrt(peak) * 1.8);
}
