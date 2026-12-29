// @vitest-environment node
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { converse } from "../assistant";
import { conversationWindow, earlierUserTurns } from "../conversation";
import { references, type Exchange } from "../contracts";
import { range } from "@/lib/ai/evals/dialogue-range";

const create = vi.hoisted(() => vi.fn((request: { text: { format: { name: string } }; input: { role: string; content: string }[] }) => {
  if (request.text?.format?.name !== "dialogue_review") throw Error("Unexpected request");
  return Promise.resolve({ status: "completed", output_text: JSON.stringify({ outcome: "accept", issue: "none", revision: null }) });
}));
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));
vi.mock("@/lib/analytics/api-usage", () => ({
  meteredOpenAIFetch: vi.fn(),
  withUsageScope: (_scope: unknown, run: () => unknown) => run(),
}));

const revision = randomUUID();
const actor = randomUUID();
const at = (seconds: number) => new Date(Date.parse("2027-03-17T10:00:00Z") + seconds * 1000).toISOString();
async function send(
  previous: Exchange | undefined, seconds: number, text: string, mode: string, reply: string,
  language = "de", retention = "conversation", stance = "statement",
) {
  create.mockResolvedValueOnce({ status: "completed", output_text: JSON.stringify({
    action: { mode, reply }, language, retention, certainty: "clear", stance,
  }) });
  const result = await converse({
    actor, previous, text, received: at(seconds), reads: { list: vi.fn(), get: vi.fn() },
    profile: { revision, preferences: { home: undefined, short: true, emojis: false } },
  });
  return result?.refs && references.parse(result.refs).exchange;
}
const [question, reaction, edit] = range[0].questions;
const original = "1. Der Wecker klingelte. 2. Die Klingel verstummte.";
const lastInput = (): { role: string; content: string }[] => create.mock.calls.slice().reverse().find(([r]) => r.text.format.name === "conversation_turn")![0].input;
const transcript = () => lastInput().map(({ role, content }) =>
  role === "user" ? { role, ...JSON.parse(content) } : { role, content });

it("keeps the text being discussed and the user's reactions in their original order", async () => {
  const draft = await send(undefined, 0, question, "talk", original);
  const first = await send(draft, 30, reaction, "react", "Die Stille am Ende.");
  const second = await send(first, 60, "Me recuerda a casa.", "react", "Muy cerca.", "es");
  await send(second, 90, edit, "talk", "Sie klingelte wieder.");
  expect(transcript()).toMatchObject([
    { role: "user", text: question },
    { role: "assistant", content: original },
    { role: "user", text: reaction },
    { role: "user", text: "Me recuerda a casa." },
    { role: "user", language: "es", current: edit },
  ]);
  expect(JSON.stringify(lastInput())).not.toMatch(/Die Stille|Muy cerca/);
});

it("drops the original on expiry, interruption or revision change even if the reaction is fresh", async () => {
  const draft = await send(undefined, 0, question, "talk", original);
  const first = await send(draft, 1790, reaction, "react", "Oh.");
  expect(JSON.stringify(earlierUserTurns(first, revision, at(1795)))).not.toContain(original);
  expect(conversationWindow(first, randomUUID(), at(1795)).recent).toEqual([]);
  await send(first, 1800, edit, "talk", "Welches Ende?");
  expect(JSON.stringify(lastInput())).not.toContain(original);
  expect(transcript()[0].text).toBe(reaction);
});

it("keeps neither the reaction nor the text for a one-off turn", async () => {
  const draft = await send(undefined, 0, question, "talk", original);
  expect(await send(draft, 1, reaction, "react", "Okay.", "de", "once")).toBeUndefined();
});

it("keeps the active language through an aside and discards the text on a new topic", async () => {
  const draft = await send(undefined, 0, question, "talk", original);
  const reactionTurn = await send(draft, 15, reaction, "react", "Oh.");
  const aside = await send(reactionTurn, 30, "En français désormais, merci.", "acknowledge", "Bien sûr.", "fr");
  const next = await send(aside, 45, "J'ai raté mon train.", "listen", "Quelle galère.", "fr");
  expect(transcript().at(-1).language).toBe("fr");
  expect(JSON.stringify(next)).not.toContain(original);
  expect(next?.answer).toBe("Quelle galère.");
});

it("never reattaches an evicted answer to another message with the same timestamp", async () => {
  let history = await send(undefined, 0, question, "talk", original);
  for (let i = 0; i < 6; i++) history = await send(history, 0, reaction, "react", "Oh.");
  await send(history, 1, edit, "talk", "Welches Ende?");
  expect(JSON.stringify(lastInput())).not.toContain(original);
  expect(lastInput()).toHaveLength(7);
});

it("retains the actual draft through two clarifications before a change of topic", async () => {
  const request = "Schreib eine Frage an den Chor zur offenen Probe.";
  const draft = "Wollen wir die nächste Probe für Gäste öffnen?";
  const first = await send(undefined, 0, request, "talk", draft);
  const edit = "Noch knapper, höchstens sechs Wörter.";
  const second = await send(first, 4, edit, "clarify", "Welchen Text meinst du?");
  expect(JSON.stringify(lastInput())).toContain(draft);
  const translate = "Und diesen Satz auf Spanisch?";
  const third = await send(second, 9, translate, "clarify", "Welchen Satz meinst du?");
  expect(JSON.stringify(lastInput())).toContain(draft);
  const current = "Was müssen wir für die Probe noch klären?";
  await send(third, 15, current, "talk", "Wann, wo und wer lädt ein?");
  expect(transcript()).toMatchObject([
    { role: "user", text: request },
    { role: "assistant", content: draft },
    { role: "user", text: edit },
    { role: "assistant", content: "Welchen Text meinst du?" },
    { role: "user", text: translate },
    { role: "assistant", content: "Welchen Satz meinst du?" },
    { role: "user", current },
  ]);
});

it("keeps revisions in order across an aside, even in the same second", async () => {
  const draft = await send(undefined, 0, "Una invitación.", "talk", "Os esperamos en el patio.", "es");
  const short = await send(draft, 0, "Más corto.", "talk", "¡Al patio!", "es");
  const aside = await send(short, 0, "What is 2 + 3?", "talk", "5", "en");
  await send(aside, 0, "Translate the first version into Japanese.", "talk", "中庭でお待ちしています。", "ja");
  expect(lastInput().filter(m => m.role === "assistant").map(m => m.content))
    .toEqual(["Os esperamos en el patio.", "¡Al patio!", "5"]);
  expect(lastInput().at(-1)?.role).toBe("user");
});

it("expires each masked reply with its own question and strips both on a private interruption", async () => {
  const start = await send(undefined, 0, "Eine Einladung?", "talk", "Treffpunkt: Park, mail@example.com");
  const followup = await send(start, 1790, "Änderung?", "clarify", "Was genau?");
  expect(JSON.stringify(followup)).toContain("Park, [E-Mail]");
  expect(JSON.stringify(followup)).not.toContain("mail@example.com");
  const interruption = earlierUserTurns(followup, revision, at(1795));
  expect(JSON.stringify(interruption)).not.toMatch(/Park|Was genau/);
  expect(references.shape.interrupted.safeParse({ ...interruption, earlier: followup?.earlier }).success).toBe(false);
  await send(followup, 1800, "Auf Deutsch.", "talk", "Okay.");
  expect(JSON.stringify(lastInput())).not.toContain("Park");
  expect(lastInput()).toHaveLength(3);
  expect(conversationWindow(followup, randomUUID(), at(1795)).dialogue).toBeUndefined();
});

it("drops whole older answers before exceeding the reply budget and preserves user constraints", async () => {
  let previous: Exchange | undefined;
  for (const [i, mark] of ["A","B","C","D"].entries())
    previous = await send(previous, i, "Version " + mark, "talk", mark.repeat(1500));
  await send(previous, 5, "Noch mal.", "talk", "OK");
  const values = lastInput().filter(m => m.role === "assistant").map(m => m.content);
  expect(values).toEqual(["B","C","D"].map(mark => mark.repeat(1500)));
  expect(transcript()[0]).toMatchObject({role:"user", text:"Version A"});
});

it.each([
  ["Für die Probe ist der Saal reserviert.", "Die Probe fällt aus.", "Ist die Probe noch aktuell?"],
  ["I will bring the drinks.", "Thanks, but Liv is taking over.", "Who is bringing the drinks?"],
  ["Nous partons samedi.", "Finalement, ce sera dimanche.", "Quel jour partons-nous ?"],
])("retains a change even when its reply is classified as a courtesy · %s", async (plan, correction, question) => {
  const first = await send(undefined, 0, plan, "talk", "OK");
  const second = await send(first, 1, correction, "acknowledge", "OK");
  await send(second, 2, question, "talk", "…");
  expect(transcript().filter(m => m.role === "user")).toMatchObject([
    { text: plan }, { text: correction }, { current: question },
  ]);
  expect(conversationWindow(second, randomUUID(), at(3)).recent).toHaveLength(0);
  expect(conversationWindow(second, revision, at(1801)).recent).toHaveLength(0);
});

it("tracks the status of separate thoughts without treating an aside as a decision", async () => {
  const idea = await send(undefined, 0, "Peut-être Rome cet été.", "talk", "On verra.", "fr", "conversation", "tentative");
  const aside = await send(idea, 10, "Çok teşekkür ederim!", "acknowledge", "Rica ederim.", "tr", "conversation", "other");
  expect(aside).toMatchObject({ received: at(0), state: "tentative", language: "tr" });
  const report = await send(aside, 20, "Ada says she is moving.", "talk", "Oh.", "en", "conversation", "reported");
  const correction = await send(report, 30, "Merci, mais pas Rome, plutôt Turin.", "acknowledge",
    "D’accord.", "fr", "conversation", "correction");
  await send(correction, 40, "Qu’est-ce qui est décidé ?", "talk", "Rien de ferme.");
  expect(transcript().filter(m => m.role === "user")).toMatchObject([
    { state: "tentative", text: "Peut-être Rome cet été." },
    { state: "reported", text: "Ada says she is moving." },
    { state: "correction", text: "Merci, mais pas Rome, plutôt Turin." },
    { current: "Qu’est-ce qui est décidé ?" },
  ]);
  const window = conversationWindow(correction, revision, at(1800));
  expect(window.dialogue?.map(t => t.state)).toEqual(["reported", "correction"]);
  expect(JSON.stringify(window.recent)).not.toContain("state");
  expect(JSON.stringify(earlierUserTurns(correction, revision, at(31)))).not.toContain("state");
  expect(conversationWindow(correction, randomUUID(), at(31)).dialogue).toBeUndefined();
});

it("retains the original draft through a recovered reaction and a later edit", async () => {
  const draft = await send(undefined, 0, question, "talk", original);
  create.mockResolvedValueOnce({ status: "completed", output_text: JSON.stringify({
    action: { mode: "react", reply: "Soll ich es ändern?" }, stance: "statement",
    language: "de", retention: "conversation", certainty: "clear",
  }) }).mockRejectedValueOnce(Error("review unavailable")).mockResolvedValueOnce({
    status: "completed", output_text: JSON.stringify({ intent: "acknowledge", reply: "Das Ende geht dir nah." }),
  });
  const result = await converse({
    actor, previous: draft, text: reaction, received: at(1), reads: { list: vi.fn(), get: vi.fn() },
    profile: { revision, preferences: { home: undefined, short: true, emojis: false } },
  });
  expect(result?.text).toBe("Das Ende geht dir nah.");
  const kept = references.parse(result?.refs).exchange;
  expect(kept?.answer).toBe("");
  await send(kept, 2, edit, "talk", "Sie klingelte wieder.");
  expect(lastInput().filter(m => m.role === "assistant").map(m => m.content)).toEqual([original]);
});
