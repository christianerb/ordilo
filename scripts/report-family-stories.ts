import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseStoryRows, suspiciousReply } from "../src/lib/ai/evals/family-story-report.ts";
import { retention } from "../src/lib/ai/evals/family-retention.ts";
import { stories as standard } from "../src/lib/ai/evals/family-stories.ts";
import { CHAT_MODEL, GENERAL_MODEL } from "../src/lib/ai/models.ts";

const aging = process.env.ORDILO_RETENTION === "1";
const stories = aging ? retention.map(p=>p.story) : standard;
const digest = createHash("sha256").update(readFileSync(aging ? "src/lib/ai/evals/family-retention.ts" : "src/lib/ai/evals/family-stories.ts")).digest("hex");
function report(file: string) {
  const rows = parseStoryRows(readFileSync(file, "utf8"));
  const byKey = new Map(rows.map(row => [row.id + "/" + row.step, row]));
  if (rows.length !== byKey.size || rows.length !== stories.reduce((n, s) => n + s.turns.length, 0))
    throw Error("Duplicate or incomplete run");
  const passed = new Set<string>();
  const groups = new Map<string, number>();
  let modeled = 0, withChatModel = 0;
  for (const story of stories) {
    const turns = story.turns.map((_, i) => {
      const row = byKey.get(story.id + "/" + i);
      if (!row || row.fingerprint !== digest || row.group !== story.group)
        throw Error("Missing turn or changed benchmark for " + story.id);
      return row;
    });
    if (aging) {
      const last = turns.at(-1)!;
      const probe = retention.find(p=>p.story.id===story.id)!;
      if (last.days !== probe.days || last.stored === undefined || last.stale === undefined || !last.fields)
        throw Error("Missing retention snapshot for " + story.id);
    }
    if (turns.some(row => row.calls.some(model => model === CHAT_MODEL || model === GENERAL_MODEL))) modeled++;
    if (turns.some(row => row.calls.includes(CHAT_MODEL))) withChatModel++;
    if (turns.every(row => row.outcome === "pass")) passed.add(story.id);
    groups.set(story.group, (groups.get(story.group) ?? 0) + Number(passed.has(story.id)));
  }
  const times = rows.flatMap(row => row.ms === null ? [] : [row.ms]).sort((a,b) => a-b);
  console.log({ file, passed: passed.size, modeled, withChatModel, turns: rows.length,
    ...(aging ? {stored:rows.filter(r=>r.stored).length, stale:rows.filter(r=>r.stale).length,
      storage: Object.fromEntries(rows.filter(r=>r.fields).map(r=>[r.id,r.fields]))} : {}),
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
