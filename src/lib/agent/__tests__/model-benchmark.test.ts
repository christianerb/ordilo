// @vitest-environment node
import { expect, it, vi } from "vitest";
import { converse } from "../assistant";
import { CHAT_MODEL } from "@/lib/ai/models";
import { probes, received, correctPlan } from "@/lib/ai/evals/agent-routing";
import { fingerprint, type Sample } from "@/lib/ai/evals/benchmark";
import { readBaseline, recordRun } from "@/lib/ai/evals/family-baseline";

// Real model, no production usage writes, web tools, family data or messaging transport.
vi.mock("@/lib/analytics/api-usage", () => ({
  withUsageScope: (_scope: unknown, run: () => unknown) => run(),
  meteredOpenAIFetch: (url: string, init: RequestInit) => {
    if (String(url) !== "https://api.openai.com/v1/responses" || JSON.parse(String(init.body)).store !== false)
      throw Error("Unexpected model request");
    return fetch(url, { ...init, redirect: "error" });
  },
}));

it.runIf(process.env.ORDILO_BENCH_MODEL === "1")("measures model decisions on synthetic requests", async () => {
  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.startsWith("placeholder"))
    throw Error("OPENAI_API_KEY fehlt. Es wurden keine Modellanfragen gesendet.");
  const baseline = process.env.ORDILO_MODEL_BASE ? readBaseline(process.env.ORDILO_MODEL_BASE) : undefined;
  const samples: Sample[] = [];
  for (const { id, group, text, expected } of probes) {
    const start = performance.now();
    let outcome: Sample["outcome"] = "error";
    try {
      const result = await converse({
        text, actor: "synthetic", received, allowFamily: true, profile: { preferences: { short: undefined, emojis: undefined, home: undefined }, revision: null },
        reads: { list: async () => ({ tasks: [], nextOffset: null }), get: async () => null },
      });
      outcome = correctPlan(expected, result) ? "pass" : "wrong-plan";
    } catch {
      // Never include provider response bodies or credentials in reports.
    }
    samples.push({ id, group, outcome, ms: Math.round(performance.now()-start) });
    if (samples.length >= 3 && samples.slice(-3).every(s => s.outcome === "error"))
      throw Error("Drei Modellfehler in Folge. Kein vollständiger Messlauf.");
  }
  const summary = recordRun({ suite: "model-routing-v1", model: CHAT_MODEL, rounds: [samples],
    fingerprint: fingerprint(["src/lib/ai/evals/agent-routing.ts"]) }, "routing", baseline);
  expect(summary.errors).toBe(0);
  expect(summary.regressions).toEqual([]);
}, 900000);

it.runIf(process.env.ORDILO_BENCH_DIALOG === "1")("measures linked turns using the previous resolved subject", async () => {
  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.startsWith("placeholder")) throw Error("Missing model key");
  const { runConversations } = await import("@/lib/ai/evals/agent-dialogs");
  const samples = await runConversations(converse);
  expect(samples).toHaveLength(16);
  const summary = recordRun({ suite: "model-dialog-v1", model: CHAT_MODEL, rounds: [samples],
    fingerprint: fingerprint(["src/lib/ai/evals/agent-dialogs.ts"]) }, "dialogs",
    process.env.ORDILO_DIALOG_BASE ? readBaseline(process.env.ORDILO_DIALOG_BASE) : undefined);
  expect(summary.errors).toBe(0);
  expect(summary.regressions).toEqual([]);
}, 900000);

// Exercise the real tool catalogue and prompt, without dispatching a decision.
it.runIf(process.env.ORDILO_HOUSEHOLD_MODEL === "1")("routes 30 everyday household messages without writes", async () => {
  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.startsWith("placeholder"))
    throw Error("OPENAI_API_KEY fehlt. Es wurden keine Modellanfragen gesendet.");
  const groups = {
    "groceries.add": ["Milch ist alle", "Das Brot ist uns ausgegangen.", "Beim Einkaufen bitte an Bananen denken.",
      "Wir brauchen noch Eier fürs Wochenende.", "Bitte bring auch Zahnpasta mit."],
    "groceries.list": ["Was fehlt noch vom Einkauf?", "Bin gerade im Supermarkt, was brauchen wir?", "Was wollte ich noch besorgen?"],
    "groceries.claim": ["Ich kümmere mich beim Einkauf ums Brot.", "Die Milch besorge ich, lasst sie für mich stehen."],
    "mealPlan.suggest": ["Hast du ne Idee fürs Abendessen?", "Was könnten wir heute kochen?", "Ich bräuchte was Veganes für heute Abend.",
      "Hast du ein Gericht, das in 20 Minuten fertig ist?", "Was kriegen wir aus unseren Vorräten zum Mittag hin?"],
    "mealPlan.week": ["Wie sieht unser Essensplan diese Woche aus?", "Was haben wir nächste Woche zum Essen eingeplant?"],
    "partnerRequest.ask": ["Frag mal Ben, ob er Freitag Mia abholen kann", "Könntest du Lea fragen, ob sie morgen fährt?",
      "Bitte frag Tom, ob er die Einkäufe übernimmt.", "Frag Anna, ob sie heute die Kinder holt.", "Kannst du Ben fragen, ob er das Abendessen macht?"],
    "partnerRequest.list": ["Hat schon jemand meine Familienanfrage beantwortet?", "Welche Anfragen aus der Familie sind noch offen?"],
    "daycareDraft": ["Mia ist krank", "Luca bleibt heute krank zu Hause.", "Schreib der Kita bitte, dass Mia morgen fehlt."],
    none: ["Ben hat Mia schon abgeholt.", "Bitte keine Milch kaufen.", "Frag Anna auf keinen Fall, ob sie fährt."],
  };
  const failed: number[] = [];
  let i = 0;
  for (const [expected, messages] of Object.entries(groups)) for (const text of messages) {
    i++;
    const result = await converse({
      text, actor: "synthetic", received, allowFamily: true, allowHousehold: true, allowCalendarProposal: true,
      allowProactive: true, profile: { preferences: { short: undefined, emojis: undefined, home: undefined }, revision: null },
      reads: { list: async () => ({ tasks: [], nextOffset: null }), get: async () => null },
    });
    const tool = result?.household;
    const actual = !tool ? "none" : tool.kind === "daycareDraft" ? tool.kind : tool.kind + "." + tool.input.action;
    if (actual !== expected || (tool?.kind === "partnerRequest" && tool.input.action === "ask" &&
      (!tool.input.excerpt || !text.includes(tool.input.excerpt) || !tool.input.person || !text.includes(tool.input.person)))) failed.push(i);
  }
  expect(i).toBe(30);
  expect(failed).toEqual([]);
}, 900000);
