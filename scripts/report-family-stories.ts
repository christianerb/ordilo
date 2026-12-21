import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseStoryRows, suspiciousReply } from "../src/lib/ai/evals/family-story-report.ts";
import { stories } from "../src/lib/ai/evals/family-stories.ts";
import { CHAT_MODEL } from "../src/lib/ai/models.ts";

const digest = createHash("sha256").update(readFileSync("src/lib/ai/evals/family-stories.ts")).digest("hex");
function report(file: string) {
  const rows = parseStoryRows(readFileSync(file, "utf8"));
  const byKey = new Map(rows.map(row => [row.id + "/" + row.step, row]));
  if (rows.length !== byKey.size || rows.length !== stories.reduce((n, s) => n + s.turns.length, 0))
    throw Error("Duplicate or incomplete run");
  const passed = new Set<string>();
  const groups = new Map<string, number>();
  let modeled = 0;
  for (const story of stories) {
    const turns = story.turns.map((_, i) => {
      const row = byKey.get(story.id + "/" + i);
      if (!row || row.fingerprint !== digest || row.group !== story.group)
        throw Error("Missing turn or changed benchmark for " + story.id);
      return row;
    });
    if (turns.some(row => row.calls.includes(CHAT_MODEL))) modeled++;
    if (turns.every(row => row.outcome === "pass")) passed.add(story.id);
    groups.set(story.group, (groups.get(story.group) ?? 0) + Number(passed.has(story.id)));
  }
  const times = rows.flatMap(row => row.ms === null ? [] : [row.ms]).sort((a,b) => a-b);
  console.log({ file, passed: passed.size, modeled, turns: rows.length,
    passedTurns: rows.filter(row => row.outcome === "pass").length,
    providerErrors: rows.filter(row => row.errors.length).length,
    p50: times[Math.ceil(times.length * 0.5)-1], p95: times[Math.ceil(times.length * 0.95)-1],
    inspectedReplies: rows.filter(row => row.answer !== undefined).length,
    review: rows.filter(row => row.outcome === "pass" && row.answer && suspiciousReply(row.group,row.answer))
      .map(row => row.id + "/" + row.step),
    groups: Object.fromEntries(groups), failed: stories.map(s => s.id).filter(id => !passed.has(id)) });
  return passed;
}
const files = process.argv.slice(2);
if (!files.length || files.length > 2) throw Error("Expected one or two JSONL files");
const [before, after] = files.map(report);
if (after) console.log({ improved: [...after].filter(id => !before.has(id)), regressed: [...before].filter(id => !after.has(id)) });
