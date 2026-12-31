/**
 * Runs the live model checks for every changed model instruction.
 * node --experimental-strip-types scripts/model-evals.ts --base origin/main
 * node --experimental-strip-types scripts/model-evals.ts --all
 */
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { affected, suiteKey, suites } from "../src/lib/ai/evals/model-suites.ts";

const args = process.argv.slice(2);
const option = (name: string) => {
  const at = args.indexOf(name);
  return at < 0 ? undefined : args[at + 1];
};
const say = (line: string) => {
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, line.replace(/^::(\w+)(?: file=([^:]+))?::/u, (_, level, file) => `**${level}** ${file ?? ""} `) + "\n\n");
};

const all = args.includes("--all");
const base = option("--base");
if (!all && !base) {
  console.error("Use --all or --base <ref>.");
  process.exit(2);
}
const changed = all
  ? []
  : execFileSync("git", ["diff", "--name-only", "--no-renames", `${base}...HEAD`], { encoding: "utf8" }).split("\n").filter(Boolean);
const plan = all ? { run: Object.keys(suites), manual: [] } : affected(changed);

for (const file of plan.manual)
  say(`::warning file=${file}::No automatic model check covers this file. Try it by hand and say so in the pull request.`);
if (!plan.run.length) {
  say("No covered model instructions changed. Nothing to check.");
  process.exit(0);
}

const store = ".model-evals";
const pending = plan.run.filter((name) => {
  const done = !all && existsSync(`${store}/${suiteKey(name)}`);
  if (done) say(`${name}: already passed with identical instructions.`);
  return !done;
});
say("Model checks to run: " + (pending.join(", ") || "none"));
if (args.includes("--list")) process.exit(0);

const key = process.env.OPENAI_API_KEY;
if (pending.length && (!key || key.startsWith("placeholder"))) {
  say("::error::Model instructions changed, but OPENAI_API_KEY is missing. No check was run, so this must not merge.");
  process.exit(1);
}

mkdirSync(store, { recursive: true });
const failed = pending.filter((name) => {
  const { tests, env } = suites[name];
  // One retry separates a single unlucky answer from a real regression.
  const run = spawnSync("npx", ["vitest", "run", "--retry=1", ...tests], {
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  const passed = run.status === 0;
  say(`${name}: ${passed ? "passed" : "FAILED"}`);
  if (passed) writeFileSync(`${store}/${suiteKey(name)}`, "");
  return !passed;
});
if (failed.length) {
  say("::error::Model checks failed: " + failed.join(", "));
  process.exit(1);
}
