// @vitest-environment node
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { it, vi } from "vitest";
import { z } from "zod";
import { ballotFiles, hideArms, reviewPage, score, type Conversation } from "@/lib/ai/evals/dialogue-blind";
import { range } from "@/lib/ai/evals/dialogue-range";
import { dialogueSample } from "@/lib/ai/evals/dialogue-sample";
import { converse } from "../assistant";
import type { Exchange } from "../contracts";
import { GENERAL_MODEL, CHAT_MODEL } from "@/lib/ai/models";

// Compare with the generic tool loop in this harness only. A deployment
// cannot switch off semantic interpretation or restore lexical shortcuts.
const armState = vi.hoisted(() => ({ baseline: false }));
vi.mock("../loop", async importOriginal => {
  const real = await importOriginal<typeof import("../loop")>();
  const runLoop: typeof real.runLoop = (actor, input) =>
    real.runLoop(actor, armState.baseline ? { ...input, conversation: undefined } : input);
  return { ...real, runLoop };
});

const mode = process.env.ORDILO_DIALOGUE_EVAL;
const root = "test-results/dialogue";
const budget = vi.hoisted(() => ({ remaining: 0, used: 0 }));
vi.mock("@/lib/analytics/api-usage", () => ({
  withUsageScope: (_scope: unknown, run: () => unknown) => run(),
  meteredOpenAIFetch: (url: string, init: RequestInit) => {
    const payload = JSON.parse(String(init.body));
    if (
      String(url) !== "https://api.openai.com/v1/responses" ||
      payload.store !== false ||
      ![CHAT_MODEL, GENERAL_MODEL].includes(payload.model) ||
      budget.remaining <= 0
    )
      throw Error("Unexpected request or exhausted budget");
    budget.remaining--;
    budget.used++;
    return fetch(url, { ...init, redirect: "error" });
  },
}));
const save = (dir: string, file: string, value: unknown) =>
  writeFileSync(join(dir, file), typeof value === "string" ? value : JSON.stringify(value, null, 2), {
    flag: "wx",
    mode: 0o600,
  });
const read = (dir: string, file: string): unknown => JSON.parse(readFileSync(join(dir, file), "utf8"));
it.runIf(mode === "live" || mode === "demo")(
  "prepares a paired comparison on synthetic households only",
  async () => {
    const demo = mode === "demo";
    const suite = z.enum(["continuity", "range", "endurance"]).default("continuity").parse(process.env.ORDILO_DIALOGUE_SUITE);
    const max = demo
      ? 0
      : z.coerce.number().int().min(10).max(8192).parse(process.env.ORDILO_DIALOGUE_REQUESTS);
    const pick = process.env.ORDILO_DIALOGUE_PICK;
    const count = demo
      ? pick?.split(",").length ?? (suite === "range" ? range.length : 2)
      : z.coerce.number().int().min(1).max(512).parse(process.env.ORDILO_DIALOGUE_CASES);
    const sample = dialogueSample(suite, count, pick);
    const apiKey = process.env.OPENAI_API_KEY?.trim() || process.env.OpenAIKey?.trim();
    if (!demo && sample.reduce((sum, item) => sum + item.questions.length * 2, 0) > max) throw Error("Insufficient request cap for the selected cases.");
    if (!demo && (!apiKey || apiKey === "placeholder-openai-key"))
      throw Error("Missing OpenAI key. No requests sent.");
    // Avoid accidentally comparing two copies of the old implementation.
    if (!demo) await import("../turn");
    const results: Conversation[] = [];
    const clocks: { id: string; step: number; arm: string; requests: number; elapsed: number; failed: boolean }[] = [];
    budget.remaining = max;
    vi.stubEnv("ORDILO_AGENT_WEB", "0");
    try {
      if (!demo) vi.stubEnv("OPENAI_API_KEY", apiKey);
      for (const [i, subject] of sample.entries()) {
        const { home, guide } = subject;
        const actor = randomUUID();
        const session: Conversation = {
          language:
            subject.language === subject.after ? subject.after : subject.language + " → " + subject.after,
          questions: subject.questions,
          guide,
          baseline: [],
          candidate: [],
        };
        for (const arm of i % 2
          ? (["candidate", "baseline"] as const)
          : (["baseline", "candidate"] as const)) {
          armState.baseline = arm === "baseline";
          let previous: Exchange | undefined;
          for (const [step, text] of subject.questions.entries()) {
            const started = performance.now();
            const before = budget.used;
            let answer: string | null = null;
            if (demo) answer = "Beispiel " + (arm === "candidate" ? "◯" : "△") + " " + (step + 1);
            else if (budget.remaining > 0)
              try {
                const reply = await converse({
                  actor,
                  received: new Date(subject.start + step * 15000).toISOString(),
                  text,
                  previous,
                  profile: {
                    revision: null,
                    preferences: {
                      home: undefined,
                      short: home.short,
                      emojis: false,
                      tone: home.warm ? "warm" : "direct",
                    },
                  },
                  reads: { list: async () => ({ tasks: [], nextOffset: null }), get: async () => null },
                });
                answer = reply?.text?.trim() || null;
                previous = reply?.refs?.exchange;
              } catch {
                previous = undefined;
              }
            session[arm].push(answer);
            clocks.push({
              id: subject.id, step, arm, requests: budget.used - before,
              elapsed: Math.round(performance.now() - started), failed: !answer,
            });
          }
        }
        results.push(session);
      }
    } finally {
      armState.baseline = false;
      vi.unstubAllEnvs();
    }
    const { key, ballot } = hideArms(results);
    const dir = join(root, (demo ? "demo-" : "live-") + key.run);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    save(dir, "review.html", reviewPage(ballot));
    save(dir, "key.json", key);
    save(dir, "metrics.json", { demo, suite, requests: budget.used, limit: max, clocks });
    process.stdout.write("Wrote " + dir + " (" + budget.used + " requests)\n");
    if (clocks.some((t) => t.failed)) throw Error("Incomplete comparison. Check local metrics.");
  },
  21_600_000,
);

it.runIf(mode === "score")("scores independent human ballots locally", () => {
  const run = z
    .string()
    .regex(/^(?:demo|live)-[0-9a-f-]{36}$/)
    .parse(process.env.ORDILO_DIALOGUE_RUN);
  const dir = join(root, run);
  const files = ballotFiles(readdirSync(dir));
  const demo = run.startsWith("demo-");
  const result = score(
    read(dir, "key.json"),
    files.map((file) => read(dir, file)),
    demo,
  );
  save(dir, "report-" + randomUUID() + ".json", { demo, ...result });
  if (!demo && (result.overall.incomplete || result.overall.invalid))
    throw Error("Incomplete comparison. See the report.");
});
