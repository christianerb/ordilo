// @vitest-environment node
import { expect, it, vi } from "vitest";
import { scripts } from "@/lib/ai/evals/dialogue-scripts";
import type { Decision } from "../loop";
import { readOnly, resolveTurn, type Interpretation } from "../turn";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));

// Hold the interpretation fixed while varying scripts. This checks the
// application boundary, not the model's language comprehension.
const actions: Decision[] = [
  {
    kind: "partnerRequest",
    input: { action: "ask", person: "Ari", excerpt: "Test" },
  },
  { kind: "weekPlan", input: {operation:{action:"briefing",enabled:true}} },
  { kind: "daycareDraft", input: { child: "Ari", day: null } },
  {
    kind: "mealPlan",
    input: {
      action: "fill",
      day: null,
      slot: "Abend",
      diet: null,
      minutes: null,
      exclude: [],
      onlyStock: false,
    },
  },
  {
    kind: "ridePlan",
    input: {
      leg: "collect",
      stance: "self_commit",
      followUp: false,
      day: null,
      when: null,
      person: "Ari",
      event: null,
    },
  },
  {
    kind: "proactiveSetting",
    setting: { kind: "nudges", enabled: true, day: null, time: null },
  },
  {
    kind: "privateTimeline",
    query: {
      language: "en",
      action: "forget",
      anchor: "Ari",
      permission: "explicit",
      category: "fact",
      days: null,
      text: null,
    },
  },
  { kind: "reminder", reminder: { at: "2027-01-02T10:00:00Z", text: "Test" } },
  {
    kind: "calendarProposal",
    proposal: {
      action: "delete",
      title: "Test",
      day: "2027-01-02",
      newDay: null,
      start: null,
      end: null,
      repeat: null,
    },
  },
  {
    kind: "calendarRevision",
    patch: { title: "New", day: null, start: null, end: null },
  },
  { kind: "holidayProposal" },
  { kind: "groceries", input: { action: "bought", items: [] } },
  { kind: "groceries", input: { action: "release", items: [] } },
];

const willingness = {
  request: true,
  commitment: true,
  correction: true,
  statement: true,
  tentative: false,
  reported: false,
  withdrawal: false,
  question: false,
  other: false,
} satisfies Record<Interpretation["stance"], boolean>;

it("covers every dialogue script", () => expect(scripts).toHaveLength(32));

// Separate cases keep failures attributable to a language and preserve the
// complete cross-product even when several builds share a runner.
it.each(scripts)("applies the same action boundary to every stance and certainty in $language",
  async ({ language, change, plan, vent }) => {
    const signal = new AbortController().signal;
    let admitted = 0, denied = 0;
    for (const stance of Object.keys(
      willingness,
    ) as Interpretation["stance"][]) {
      for (const certainty of ["clear", "ambiguous", "unknown"] as const) {
        for (const mode of ["lookup", "propose"] as const) {
          const expected =
            mode === "propose" && certainty === "clear" && willingness[stance];
          const turn = {
            action: { mode },
            certainty,
            language,
            stance,
            retention: "conversation",
          };
          create.mockResolvedValue({ status: "completed", output_text: JSON.stringify(turn) });
          for (const action of actions) {
            const result = await resolveTurn(
              {
                style: "",
                current: change,
                previous: { question: plan, answer: vent },
                pending: false,
                hasPrivateContext: true,
              },
              signal,
              async () => action,
            ).catch((error: unknown) => {
              if (
                !(error instanceof Error) ||
                error.message !== "Inconsistent action"
              )
                throw error;
              return undefined;
            });
            if (
              expected !== Boolean(result) ||
              (result && result.kind !== action.kind)
            )
              throw Error(
                [language, stance, certainty, mode, action.kind].join(" "),
              );
            if (result) admitted++;
            else denied++;
          }
        }
      }
    }
    expect(admitted).toBe(4 * actions.length);
    expect(denied).toBe(50 * actions.length);
  }, 30_000);

it("does not grant read access to future actions on familiar tools", () => {
  for (const kind of [
    "groceries",
    "mealPlan",
    "weekPlan",
    "ridePlan",
    "partnerRequest",
    "privateTimeline",
    "proactiveSetting",
    "unknown",
  ]) {
    const incoming: unknown = {
      kind,
      input: { action: "new", stance: "new" },
      query: { action: "new" },
      setting: { kind: "new" },
    };
    expect(readOnly(incoming as Decision)).toBe(false);
  }
});
