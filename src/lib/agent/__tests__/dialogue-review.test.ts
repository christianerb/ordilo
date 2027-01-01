// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { CHAT_MODEL, GENERAL_MODEL } from "@/lib/ai/models";
import { reviewDialogue } from "../dialogue-review";
import { conversationalTurn, type ConversationInput, type Interpretation } from "../turn";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));
beforeEach(() => { create.mockReset(); });

const context: ConversationInput = {
  current: "Era una broma. Hoy solo quiero que me escuches.",
  style: "short", pending: false, hasPrivateContext: false,
  previous: { question: "Todo para mí, estupendo.", answer: "¿Por dónde empezamos?" },
  earlier: [{ text: "Sin prisas.", at: "2027-01-02T10:00:00Z", answer: "earlier-answer" }],
};
const turn: Interpretation = { mode: "listen", stance: "statement", language: "es",
  retention: "conversation", certainty: "clear", reply: "Haz una lista." };
const ok = (output: object) => ({ status: "completed", output_text: JSON.stringify(output) });
const { mode, reply, ...common } = turn;
const initial = ok({ action: { mode, reply }, ...common });
const repair = "Cansa tener que llevarlo todo tú.";
const revision = ok({ outcome: "revise", issue: "pressure", revision: repair });
const accept = ok({ outcome: "accept", issue: "none", revision: null });
const signal = new AbortController().signal;

it("checks a repair independently without executing tools or learning the disclosure", async () => {
  const delegate = vi.fn();
  create.mockResolvedValueOnce(initial).mockResolvedValueOnce(revision).mockResolvedValueOnce(accept);
  const answer = await conversationalTurn(context, signal, delegate);
  expect(answer).toMatchObject({ kind: "answer", text: repair, language: "es", retention: "conversation" });
  expect(delegate).not.toHaveBeenCalled();
  const [[first], [review], [check]] = create.mock.calls;
  expect(review.model).not.toBe(first.model);
  expect(check.model).not.toBe(review.model);
  for (const [request, opts] of create.mock.calls.slice(1)) {
    expect(request.store).toBe(false);
    expect(request.tools).toBeUndefined();
    expect(request.input).not.toContain("earlier-answer");
    expect(opts.signal).toBe(signal);
  }
  expect(JSON.parse(check.input).draft).toEqual(repair);
  expect(check.input).not.toContain(turn.reply);
});

it.each([{ pending: true }, { hasPrivateContext: true }, { previous: undefined },
  { previousLookup: "calendar" as const }, { previous: { question: "Private", answer: "" } }])(
  "skips withheld, single-turn and action contexts", async delta => {
    expect(await reviewDialogue({ ...context, ...delta }, turn, "text", signal)).toBe("text");
    expect(await reviewDialogue(context, { ...turn, retention: "once" }, "text", signal)).toBe("text");
    expect(create).not.toHaveBeenCalled();
  });

it("can only recover conversationally if a second verdict rejects the revision", async () => {
  const delegate = vi.fn();
  create.mockResolvedValueOnce(initial).mockResolvedValueOnce(revision).mockResolvedValueOnce(revision)
    .mockResolvedValueOnce(ok({ intent: "acknowledge", reply: "Te escucho." }));
  const answer = await conversationalTurn(context, signal, delegate);
  expect(answer).toEqual({ kind: "answer", text: "Te escucho.", language: turn.language, retention: "conversation" });
  const recovery = create.mock.calls[3][0];
  expect(recovery.input).not.toContain(repair);
  expect(recovery.input).not.toContain(context.previous!.question);
  expect(recovery.instructions).toContain("no invitation");
  expect(delegate).not.toHaveBeenCalled();
});

it("refuses unsafe replacements and never turns a model verdict into an action", async () => {
  for (const bad of [ok({ outcome: "accept", issue: "language", revision: null }),
      ok({ outcome: "revise", issue: "scope", revision: "https://example.com" }),
      { status: "incomplete" }]) {
    create.mockResolvedValueOnce(bad);
    expect(await reviewDialogue(context, { ...turn, mode: "talk", stance: "correction" }, "original", signal)).toBeUndefined();
  }
  expect(create).toHaveBeenCalledTimes(3);
  await expect(reviewDialogue(context, turn, "draft", AbortSignal.abort())).rejects.toThrow();
  expect(create).toHaveBeenCalledTimes(3);
});

it("resolves competing versions with the stronger model before deciding on a lookup", async () => {
  const reply = "C’est le train. L’heure reste à décider.";
  const handoff = vi.fn();
  const previous = { question: "Finalement en train, horaire à voir.", answer: "D’accord." };
  const question = { ...context, current: "Alors comment on y va, et quand ?", previous,
    previousState: "correction" as const };
  create.mockResolvedValueOnce(ok({ ...common, language: "fr", stance: "question", action: { mode: "talk", reply } }))
    .mockResolvedValueOnce(accept);
  expect(await conversationalTurn(question, signal, handoff)).toMatchObject({ text: reply });
  expect(create.mock.calls.map(([r]) => r.model)).toEqual([CHAT_MODEL, GENERAL_MODEL]);
  expect(handoff).not.toHaveBeenCalled();
});

it("checks a comparison against earlier eligible drafts but never a withheld lookup", async () => {
  const followUp = { ...context, current: "Compara los dos finales." };
  const comparison: Interpretation = { ...turn, mode: "reason", stance: "request", reply: null };
  create.mockResolvedValueOnce(accept);
  expect(await reviewDialogue(followUp, comparison, "comparison", signal)).toBe("comparison");
  expect(JSON.parse(create.mock.calls[0][0].input).history).toEqual([
    { speaker: "user", text: "Sin prisas.", at: context.earlier![0].at },
    { speaker: "assistant", text: "earlier-answer" },
    { speaker: "user", text: context.previous!.question },
    { speaker: "assistant", text: context.previous!.answer },
  ]);
  await reviewDialogue({ ...followUp, previousLookup: "calendar" }, comparison, "comparison", signal);
  expect(create).toHaveBeenCalledOnce();
});

it("reviews a replacement and its independent verification against the same ordered reports", async () => {
  const at = "2027-01-02T10:00:00Z";
  const request: ConversationInput = {
    ...context, current: "Who is still going?", currentAt: at,
    earlier: [{ text: "Ada and Leo will go.", at, state: "reported", answer: "Sounds good." }],
    previous: { question: "Leo cancelled.", answer: "So both will go?" },
    previousAt: at, previousState: "correction",
  };
  const draft: Interpretation = { ...turn, language: "en", mode: "talk", stance: "question", reply: "Both." };
  create.mockResolvedValueOnce(ok({ outcome: "revise", issue: "unsupported", revision: "Only Ada." }))
    .mockResolvedValueOnce(accept);
  expect(await reviewDialogue(request, draft, "Both.", signal)).toBe("Only Ada.");
  expect(create).toHaveBeenCalledTimes(2);
  for (const [i, [call]] of create.mock.calls.entries()) {
    expect(JSON.parse(call.input)).toEqual({
      history: [
        { speaker: "user", text: "Ada and Leo will go.", at, state: "reported" },
        { speaker: "assistant", text: "Sounds good." },
        { speaker: "user", text: "Leo cancelled.", at, state: "correction" },
        { speaker: "assistant", text: "So both will go?" },
      ],
      current: request.current, currentAt: at, language: "en", mode: "talk", draft: i ? "Only Ada." : "Both.",
    });
  }
});
