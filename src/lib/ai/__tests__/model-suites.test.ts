// @vitest-environment node
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { affected, manual, modelInputs, shared, suiteKey, suites } from "../evals/model-suites";

const listed = new Set([...Object.values(suites).flatMap((suite) => suite.files), ...manual, ...shared]);
// These only check for a key, record usage or compute retrieval vectors.
const withoutInstructions = new Set(["src/app/api/documents/[id]/analyze/route.ts", "src/lib/ai/embeddings.ts", "src/lib/ai/search.ts", "src/lib/analytics/api-usage.ts"]);
const callsModel =
  /\.responses\s*\.(?:create|parse|stream)\(|\bOPENAI_API_KEY\b|api\.openai\.com|\bnew ToolLoopAgent\(|\brunLoop\(|\binstructions:\s*[`"(]/u;

describe("live checks for model instructions", () => {
  it("knows every source file that talks to a model", () => {
    const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "src"], { encoding: "utf8" })
      .split("\n").filter((file) => /\.tsx?$/u.test(file) && !/__tests__|\.test\.|\/evals\//u.test(file) && existsSync(file));
    const missing = files.filter((file) =>
      !listed.has(file) && !withoutInstructions.has(file) && callsModel.test(readFileSync(file, "utf8")));
    expect(missing).toEqual([]);
  });

  it("points to files that exist and tests that react to their switch", () => {
    for (const file of listed) expect(existsSync(file), file).toBe(true);
    for (const { tests, env } of Object.values(suites)) {
      const source = tests.map((file) => readFileSync(file, "utf8")).join("\n");
      for (const name of Object.keys(env)) expect(source, name).toContain("process.env." + name);
    }
  });

  it("selects only the checks a change can affect", () => {
    expect(affected(["src/lib/agent/document-reading.ts", "README.md"])).toEqual({ run: ["documents"], manual: [] });
    expect(affected(["src/components/ordilo/button.tsx"])).toEqual({ run: [], manual: [] });
    expect(affected(["src/lib/agent/turn.ts"]).run).toEqual(expect.arrayContaining(["conversation", "retention"]));
    expect(affected(["src/lib/ai/models.ts"]).run).toEqual(Object.keys(suites));
    expect(affected(["src/lib/whatsapp/spoken.ts"])).toEqual({ run: [], manual: ["src/lib/whatsapp/spoken.ts"] });
  });

  it("follows a schema that is sent to the model but defined elsewhere", () => {
    const schema = "src/lib/schemas/extraction.ts";
    expect(affected([schema]).run).toEqual(expect.arrayContaining(["prompts", "app"]));
    expect(affected(["src/lib/week/draft.ts"]).run).toContain("prompts");
    expect(affected(["src/lib/agent/plan-search.ts"]).run).toContain("conversation");
    expect(affected(["src/lib/agent/personal-details.ts"]).run).toContain("recall");
    expect(affected(["src/lib/ai/dialogue.ts"]).manual).toContain("src/app/api/realtime/live/session/route.ts");
    const read = (path: string) => readFileSync(path, "utf8");
    expect(suiteKey("prompts", (path) => read(path) + (path === schema ? "\n" : ""))).not.toBe(suiteKey("prompts"));
    expect(modelInputs(["src/lib/ai/extraction.ts"])).not.toContain("src/lib/analytics/api-usage.ts");
  });

  it("runs again when cases or scoring outside the test file change", () => {
    const read = (path: string) => readFileSync(path, "utf8");
    for (const file of ["agent-routing.ts", "agent-routing-score.ts", "agent-dialogs.ts", "mixed-routing.ts"].map((name) => "src/lib/ai/evals/" + name)
      .concat("docs/quality/model-routing-v1.json")) {
      expect(affected([file]).run, file).toContain("conversation");
      expect(suiteKey("conversation", (path) => read(path) + (path === file ? "\n" : ""))).not.toBe(suiteKey("conversation"));
    }
    expect(affected(["src/lib/ai/evals/incidental-memory.ts"]).run).toContain("observation");
  });

  it("only reuses a result for identical instructions and cases", () => {
    const before = suiteKey("documents", () => "a");
    expect(suiteKey("documents", () => "a")).toBe(before);
    expect(suiteKey("documents", (path) => (path.endsWith("document-reading.ts") ? "b" : "a"))).not.toBe(before);
    expect(suiteKey("documents", (path) => (path.includes("__tests__") ? "b" : "a"))).not.toBe(before);
  });
});
