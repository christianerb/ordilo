import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path/posix";

// Which live check covers which model instructions. A unit test fails when a
// file calls a model without being listed here, so new prompts cannot slip by.
export type Suite = { tests: string[]; env: Record<string, string>; files: string[] };

const agent = (names: string) => names.split(" ").map((name) => `src/lib/agent/${name}.ts`);
const tests = (...names: string[]) => names.map((name) => `src/lib/agent/__tests__/${name}.test.ts`);

const persona = [...agent("voice"), "src/lib/ai/dialogue.ts"];
const understanding = agent("turn conversation contracts locale");
const tools = agent(
  "assistant loop household-tools tasks family-intent family-path family-reference family-summary family-document recall episodes latest-upload matching-days calendar-range calendar-request",
);

export const suites: Record<string, Suite> = {
  initiative: {
    tests: tests("initiative-model"),
    env: { ORDILO_INITIATIVE_MODEL: "1" },
    files: [...agent("initiative-decision initiative-preferences turn assistant card-copy"),
      "src/lib/whatsapp/advisor.ts", "src/lib/whatsapp/advisor-policy.ts", "src/lib/whatsapp/advisor-evidence.ts"],
  },
  conversation: {
    tests: tests("model-benchmark"),
    env: {
      ORDILO_BENCH_MODEL: "1",
      ORDILO_BENCH_DIALOG: "1",
      ORDILO_MIXED_MODEL: "1",
      ORDILO_MODEL_BASE: "docs/quality/model-routing-v1.json",
    },
    files: [...persona, ...understanding, ...tools],
  },
  recall: {
    tests: tests("recall-model"),
    env: { ORDILO_RECALL_MODEL: "1" },
    files: [...understanding, ...tools],
  },
  appointmentCopy: {
    tests: tests("appointment-copy-model"),
    env: { ORDILO_APPOINTMENT_COPY_MODEL: "1" },
    files: agent("card-copy appointment-labels"),
  },
  continuity: {
    tests: tests("implicit-model"),
    env: { ORDILO_CONTEXT_PROBE: "1" },
    files: [...understanding, ...agent("assistant plan-search plan-reply observe-plan plan-history")],
  },
  reportedPlans: {
    tests: tests("reported-plans-model"),
    env: { ORDILO_REPORTED_PLANS_MODEL: "1" },
    files: agent("turn plan"),
  },
  character: {
    tests: tests("character-model"),
    env: { ORDILO_CHARACTER_MODEL: "1" },
    files: [...persona, ...agent("turn")],
  },
  behavior: {
    tests: tests("behavior"),
    env: { ORDILO_BEHAVIOR_LIVE: "1" },
    files: agent("turn voice"),
  },
  retention: {
    tests: tests("turn-retention-model"),
    env: { ORDILO_RETENTION_MODEL: "1", ORDILO_SOURCE_MODEL: "1" },
    files: agent("turn"),
  },
  everyday: {
    tests: tests("everyday-model"),
    env: { ORDILO_RECALL_MODEL: "1" },
    files: agent("observe-everyday"),
  },
  observation: {
    tests: tests("observation-model"),
    env: { ORDILO_OBSERVATION_MODEL: "1" },
    files: agent("observe-turn observation"),
  },
  questions: {
    tests: tests("questions-model"),
    env: { ORDILO_QUESTION_MODEL: "1" },
    files: [...agent("file-question quoted-task latest-upload loop turn dialogue-review"), "src/lib/whatsapp/dialog-file-question.ts"],
  },
  shoppingMeaning: {
    tests: tests("shopping-meaning-model"),
    env: { ORDILO_SHOPPING_MEANING_MODEL: "1" },
    files: [...agent("household-tools loop turn"), "src/lib/whatsapp/family-planner.ts", "src/lib/week/talk.ts"],
  },
  agreements: {
    tests: tests("agreements-model"),
    env: { ORDILO_AGREEMENTS_MODEL: "1" },
    files: agent("turn household-tools family-requests family-names"),
  },
  calendarLanguage: {
    tests: tests("calendar-language-model"),
    env: { ORDILO_CALENDAR_LANGUAGE_MODEL: "1" },
    files: ["src/lib/whatsapp/routing.ts", "src/lib/whatsapp/dialog-pilot.ts", "src/lib/whatsapp/calendar-actions.ts",
      ...agent("turn loop calendar-request")],
  },
  notes: {
    tests: tests("family-notes-model"),
    env: { ORDILO_NOTES_MODEL: "1" },
    files: agent("family-notes turn loop assistant voice"),
  },
  appointmentTime: {
    tests: tests("calendar-evidence-model"),
    env: { ORDILO_APPOINTMENT_TIME_MODEL: "1" },
    files: agent("calendar-evidence calendar-range"),
  },
  uploadDialogue: {
    tests: tests("upload-dialogue-model"),
    env: { ORDILO_UPLOAD_MODEL: "1" },
    files: [...agent("upload-excerpts upload-event upload-labels card-copy turn assistant document-answer"),
      "src/lib/whatsapp/dialog-upload.ts", "src/lib/whatsapp/recent-upload.ts", "src/lib/whatsapp/upload-calendar.ts"],
  },
  documents: {
    tests: tests("document-reading-model"),
    env: { ORDILO_DOCUMENT_MODEL: "1" },
    files: agent("document-reading"),
  },
  prompts: {
    tests: ["src/lib/ai/__tests__/prompts-model.test.ts"],
    env: { ORDILO_PROMPT_MODEL: "1" },
    files: [
      ...agent("dialogue-review capture temporary document-answer card-copy plan observe-household overview"),
      "src/lib/whatsapp/fragments.ts",
      "src/lib/whatsapp/intent.ts",
      "src/lib/whatsapp/voice-repair.ts",
      "src/lib/week/extract.ts",
      "src/lib/family-memory/semantic.ts",
      "src/lib/ai/inbound-email-insights.ts",
      "src/lib/schemas/inbound-email.ts",
      "src/lib/ai/extraction.ts",
      "src/lib/ai/reranking.ts",
      "src/lib/ai/query-expansion.ts",
    ],
  },
  storyReview: {
    tests: tests("story-review-model"),
    env: { ORDILO_STORY_REVIEW_MODEL: "1" },
    files: ["src/lib/ai/evals/story-review.ts", "src/lib/ai/evals/family-stories.ts"],
  },
  app: {
    tests: ["src/lib/ai/__tests__/chat-model.test.ts"],
    env: { ORDILO_CHAT_MODEL: "1" },
    files: ["src/lib/ai/chat.ts", "src/lib/ai/tools.ts", "src/lib/ai/dialogue.ts"],
  },
};

// Speech, live audio and the public web have no repeatable automatic check.
// The gate names them loudly instead of pretending they were covered.
export const manual = [
  "src/app/api/realtime/live/session/route.ts",
  "src/app/api/realtime/session/route.ts",
  "src/app/api/realtime/transcribe/route.ts",
  "src/lib/realtime/live-session-control.ts",
  "src/lib/realtime/use-realtime-transcription.ts",
  "src/lib/whatsapp/spoken.ts",
  "src/lib/whatsapp/voice.ts",
  "src/lib/agent/browser.ts",
  "src/lib/agent/research.ts",
  "src/lib/agent/research-plan.ts",
  "src/lib/ai/web-search.ts",
];

// A different model answers the same instructions differently.
export const shared = ["src/lib/ai/models.ts", "src/lib/ai/chat-client.ts"];

type Read = (path: string) => string;
const fromDisk: Read = (path) => readFileSync(path, "utf8");
const imports = /import\s+(?!type\b)\{([^}]*)\}\s*from\s*"((?:@\/|\.)[^"]+)"/gu;

function locate(from: string, file: string) {
  const path = from.startsWith("@/") ? "src/" + from.slice(2) : join(dirname(file), from);
  return [path + ".ts", path + ".tsx", path + "/index.ts"].find((name) => existsSync(name));
}

// Field names, descriptions and allowed values reach the model as well. They
// are often defined in another file, so follow the imports to those files.
export function modelInputs(files: readonly string[], read = fromDisk) {
  const found = new Set(files);
  for (const file of found) {
    for (const [, names, from] of read(file).matchAll(imports)) {
      const target = locate(from, file);
      if (!target || found.has(target)) continue;
      const source = read(target);
      const sent = names.split(",").map((name) => name.trim().split(/\s+as\s+/u)[0]).filter((name) => /^[\w$]+$/u.test(name))
        .some((name) => new RegExp(`export const ${name.replace("$", "\\$")}\\b[^=]*=\\s*(?:z\\b|tool\\(|[\\[{"'\`])`, "u").test(source));
      if (sent) found.add(target);
    }
  }
  return [...found];
}

// Cases and scoring often live next to the test instead of inside it.
export function caseFiles({ tests: cases, env }: Suite, read = fromDisk) {
  const found = new Set([...cases, ...Object.values(env).filter((value) => value.includes("/"))]);
  for (const file of found) {
    for (const [, from] of read(file).matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*)"((?:@\/|\.)[^"]+)"/gu)) {
      const target = locate(from, file);
      if (target?.includes("/evals/")) found.add(target);
    }
  }
  return [...found];
}

export function affected(changed: readonly string[]) {
  const names = Object.keys(suites);
  const hit = new Set(changed);
  return {
    run: shared.some((file) => hit.has(file))
      ? names
      : names.filter((name) => [...modelInputs(suites[name].files), ...caseFiles(suites[name])].some((file) => hit.has(file))),
    manual: manual.filter((file) => modelInputs([file]).some((input) => hit.has(input))),
  };
}

// Identical instructions and cases do not need to be paid for twice.
export function suiteKey(name: string, read = fromDisk) {
  const { files, env } = suites[name];
  const hash = createHash("sha256").update(JSON.stringify(env));
  for (const file of new Set([...modelInputs(files, read), ...caseFiles(suites[name], read), ...shared])) hash.update("\0" + file + "\0" + read(file));
  return `${name}-${hash.digest("hex").slice(0, 32)}`;
}
