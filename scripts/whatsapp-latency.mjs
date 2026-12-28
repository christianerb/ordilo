// Feed a redacted JSONL projection of the two receipt events on stdin.
// Never echo input, paths, message contents, identifiers or unknown fields.
import { createInterface } from "node:readline";
const ack = [];
let missing = 0,
  failed = 0;
for await (const line of createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
})) {
  let row;
  try {
    row = JSON.parse(line);
  } catch {
    missing++;
    continue;
  }
  if (row?.event === "whatsapp.ack_failed") {
    failed++;
    continue;
  }
  if (row?.event !== "whatsapp.ack") continue;
  if (!Number.isInteger(row.status) || row.status < 200 || row.status >= 300) {
    failed++;
    continue;
  }
  const elapsed = row.queueToAckMs;
  if (!Number.isSafeInteger(elapsed) || elapsed < 0) {
    missing++;
    continue;
  }
  ack.push(elapsed);
}
function report(samples) {
  samples.sort((a, b) => a - b);
  const percentile = (p) => samples[Math.ceil(samples.length * p) - 1] ?? null;
  return {
    samples: samples.length,
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
    below1500Ms: samples.filter((n) => n < 1500).length,
  };
}
console.log(
  JSON.stringify({
    ack: report(ack),
    failedReceipts: failed,
    invalidSamples: missing,
  }),
);
