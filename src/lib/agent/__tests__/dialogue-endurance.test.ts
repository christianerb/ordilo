// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { homes } from "@/lib/ai/evals/dialogue-lab";
import { endurance } from "@/lib/ai/evals/dialogue-endurance";
import { readContext, storeContext } from "@/lib/whatsapp/context";
import { conversationWindow, remember, retainReplies } from "../conversation";
import { converse } from "../assistant";
import { runLoop } from "../loop";
import type { Exchange } from "../contracts";

vi.mock("../loop", () => ({ runLoop: vi.fn() }));

const config = { version: "v27.0", access: "", secret: "", phoneId: "0", number: "1",
  verify: "", key: randomBytes(32).toString("hex") };

it("keeps corrections through 20–50 turns and isolates a broken session before recall", async () => {
  const cases = homes().flatMap(home => [endurance(home, false), endurance(home, true)]);
  expect(new Set(cases.map(s => s.id)).size).toBe(1024);
  expect(new Set(cases.map(s => s.questions.join("\n"))).size).toBe(cases.length);
  expect(new Set(cases.map(s => s.questions.length)).size).toBe(31);
  expect(new Set(cases.map(s => s.language)).size).toBe(32);
  let count = 0;
  for (const { id, home, questions, start, after } of cases) {
    const revision = randomUUID();
    const auth = { actor: randomUUID(), family: randomUUID(), scopes: ["tasks.read"] };
    const binding = randomUUID();
    let previous: Exchange | undefined;
    const at = (step: number) => new Date(start + step * 15000).toISOString();
    for (const [step, text] of questions.entries()) {
      count++;
      const received = at(step);
      const window = conversationWindow(previous, revision, received);
      const { exchange } = remember(text, "reply-" + step, revision);
      exchange.received = received;
      if (step === 2) exchange.state = "correction";
      if (window.dialogue) exchange.earlier = retainReplies(window.dialogue);
      if (step === questions.length - 2) {
        const correction = window.dialogue?.find(t => t.state === "correction");
        if (correction?.at !== at(2) || correction.answer || correction.text !== questions[2])
          throw Error(id + " lost correction or replayed private text");
        if (window.recent.some(t => t.at === at(2)) || window.dialogue!.length > 6)
          throw Error(id + " expanded planner history");
        // Exercise the real assistant boundary with a simulated decision.
        const fake = vi.mocked(runLoop);
        fake.mockClear();
        fake.mockResolvedValueOnce({ kind: "answer", text: "OK", retention: "once", language: after });
        const reply = await converse({ actor: auth.actor, text, received, previous,
          reads: { list: async () => ({ tasks: [], nextOffset: null }), get: async () => null },
          profile: { revision, preferences: { home: undefined, short: true, emojis: false } } });
        const request = fake.mock.calls[0]?.[1];
        if (!request?.conversation?.earlier?.some(t => t.at === at(2)) || reply?.refs ||
            request.message.includes(at(2))) throw Error(id + " incorrect disclosure");
        // The one-off message supplies no new state. Re-open only its predecessor.
        const sealed = storeContext(config, binding, id, auth, { ...remember("", "", revision), exchange: previous });
        const data = { source: id, sealed };
        const fresh = readContext(config, binding, auth, data)?.exchange;
        if (!fresh || conversationWindow(fresh, randomUUID(), received).dialogue ||
            conversationWindow(fresh, revision, at(122)).dialogue?.some(t => t.at === at(2)))
          throw Error(id + " extended clock or revision");
        const changed = home.edit ? { ...auth, actor: randomUUID() } : { ...auth, scopes: [] };
        if (readContext(config, binding, changed, data) ||
            readContext(config, binding, auth, { ...data, sealed: sealed.slice(0, -4) }))
          throw Error(id + " reopened inaccessible context");
        continue;
      }
      previous = exchange;
    }
  }
  expect(count).toBe(35616);
  process.stdout.write("long-dialogue " + JSON.stringify({ cases: cases.length, turns: count, modelCalls: 0 }) + "\n");
}, 120000);

it("prioritizes a later withdrawal and never evicts current constraints to exceed the budget", () => {
  const at = "2027-01-02T00:00:00.000Z";
  const history: Exchange = { question: "latest", answer: "ok", revision: null, received: at,
    earlier: [{ text: "change", at, state: "correction" }, ...Array.from({ length: 5 }, () => ({ text: "x", at }))] };
  const read = () => conversationWindow(history, null, at).dialogue!;
  expect(read()[0].text).toBe("change");
  history.state = "withdrawal";
  expect(read().some(t => t.state === "correction")).toBe(false);
  history.state = undefined;
  history.earlier![0].text = "a".repeat(1500);
  history.earlier![3].text = "b".repeat(1400);
  history.question = "c".repeat(1400);
  expect(read().some(t => t.state === "correction")).toBe(false);
  expect(read().at(-1)?.text).toBe(history.question);
});
