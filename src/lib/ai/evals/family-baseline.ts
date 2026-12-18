import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fingerprint, renderBenchmark, summarize, type Run, type Sample } from "./benchmark";
import { family100 } from "./family-100";

const files = ["whatsapp-family-v1.ts","family-100.ts"].map(f => "src/lib/ai/evals/" + f);
export function familyRun(rounds: Sample[][]): Run {
  return { suite: "signed-family-v1", fingerprint: fingerprint(files), model: null, rounds };
}
export function familySamples(scores: Sample["outcome"][], times: number[]): Sample[] {
  return family100.map((item,i) => ({ id: "F" + String(i+1).padStart(3,"0"), group: item.group, outcome: scores[i], ms: times[i] }));
}
export function recordRun(data: Run, file: string, baseline?: Run) {
  const result = summarize(data,baseline);
  const dir = "test-results/ordilo";
  mkdirSync(dir, { recursive: true });
  const sha = execFileSync("git", ["rev-parse","HEAD"], { encoding: "utf8" }).trim();
  const dirty = execFileSync("git", ["status","--porcelain","--","src","scripts","package.json"], { encoding: "utf8" }).length > 0;
  writeFileSync(dir+"/"+file+".json", JSON.stringify({ sha, dirty, at: new Date().toISOString(), data, result }, null, 2)+"\n");
  const report = renderBenchmark(data,baseline);
  writeFileSync(dir+"/"+file+".md",report);
  process.stdout.write(report);
  if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY,report,{ flag: "a" });
  return result;
}
export function readBaseline(path: string): Run {
  return JSON.parse(readFileSync(path,"utf8")).data;
}
