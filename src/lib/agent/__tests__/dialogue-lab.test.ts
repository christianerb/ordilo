// @vitest-environment node
import { it, expect, vi } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { homes, scenario, variants, type Home, type Variant } from "@/lib/ai/evals/dialogue-lab";
import { scripts } from "@/lib/ai/evals/dialogue-scripts";
import { interruptedExchange, masked } from "../conversation";
import { converse } from "../assistant";
import { runLoop } from "../loop";
import { readContext, storeContext } from "@/lib/whatsapp/context";
import { digest } from "@/lib/whatsapp/config";
import type { Exchange } from "../contracts";

vi.mock("../loop", () => ({ runLoop: vi.fn() }));

const config = {
  version: "v27.0",
  access: "",
  secret: "",
  phoneId: "0",
  number: "1",
  verify: "",
  key: randomBytes(32).toString("hex"),
};
const fixture = (home: Home) => ({
  family: randomUUID(),
  binding: randomUUID(),
  revision: randomUUID(),
  accounts: Array.from({ length: home.adults }, () => randomUUID()),
  members: Array.from({ length: home.adults + home.children }, () => randomUUID()),
  scopes: home.edit ? ["tasks.read", "tasks.propose"] : ["tasks.read"],
});
const broken = new Set<Variant>([
  "revoked",
  "observer",
  "newHousehold",
  "newPhone",
  "newScopes",
  "wrongQuote",
  "damaged",
  "expired",
  "future",
  "staleFocus",
]);
async function verify(home: Home, family: ReturnType<typeof fixture>, variant: Variant) {
  const { id, questions, start, language, after } = scenario(home, variant);
  let { revision, binding } = family;
  let access = { actor: family.accounts[0], family: family.family, scopes: family.scopes };
  let incoming: ReturnType<typeof readContext>;
  let previous: Exchange | undefined;
  const unavailable = broken.has(variant);
  const at = (step: number) => new Date(start + step * 15000).toISOString();
  const fail = (reason: string) => {
    throw Error(id + " " + reason);
  };
  for (let i = 0; i < questions.length; i++) {
    const challenge = i === 3;
    const received =
      challenge && variant === "expired" ? at(122) : challenge && variant === "future" ? at(-1) : at(i);
    vi.mocked(runLoop).mockClear();
    vi.mocked(runLoop).mockResolvedValueOnce({
      kind: "answer",
      text: "private reply " + i + (i === 0 ? " " + family.members.join(" ") : ""),
      language: i < 2 ? language : after,
      // Only the correction keeps the reply before it, as an open dialogue does.
      keepDialogue: i === 2 || undefined,
    });
    const result = await converse({
      actor: access.actor,
      received,
      text: questions[i],
      previous,
      profile: {
        revision,
        preferences: { home: undefined, short: home.short, emojis: false, tone: home.warm ? "warm" : "direct" },
      },
      reads: { list: async () => ({ tasks: [], nextOffset: null }), get: async () => null },
    });
    const refs = result && "refs" in result ? result.refs : undefined;
    const request = vi.mocked(runLoop).mock.calls[0]?.[1];
    const window = request?.conversation;
    if (!window || !refs) return fail("no handoff");
    if (window.current !== masked(questions[i])) fail("wrong request");
    if (i < 3 && window.language !== (i ? language : undefined)) fail("lost language");
    // Check inputs, not the fluency of our own fake answers.
    if (challenge) {
      const planner = JSON.parse(request.message);
      const combined = JSON.stringify([window, request.message]);
      if (unavailable) {
        if (window.previous || window.earlier || window.language || planner.previous || planner.earlier)
          fail("stale context");
      } else {
        const interrupted = variant === "birthday";
        const turns = [
          ...(window.earlier ?? []),
          ...(window.previous && previous?.received
            ? [{ text: window.previous.question, at: previous.received }]
            : []),
        ];
        if (window.language !== after) fail("lost language");
        if (!interrupted && window.previous?.answer !== "private reply 2") fail("lost reply");
        if (!interrupted && window.earlier?.find((t) => t.at === at(1))?.answer !== "private reply 1")
          fail("lost dialogue");
        if (request.message.includes("private reply 1")) fail("private planner replay");
        if (!turns.some((t) => t.text === masked(questions[2]) && t.at === at(2))) fail("lost correction");
        if (!turns.some((t) => t.text === masked(questions[0]) && t.at === at(0))) fail("lost origin");
        if (
          combined.includes("test@redaction.example") ||
          combined.includes("private reply 0") ||
          family.members.some((member) => combined.includes(member))
        )
          fail("private replay");
        if (interrupted && (window.previous || combined.includes("private reply")))
          fail("leaked interruption");
        if (variant === "longHistory" && turns.length !== 6) fail("unbounded window");
      }
    }
    if (i === 0 && variant === "longHistory")
      refs.exchange.earlier = Array.from({ length: 6 }, (_, n) => ({ text: String(n), at: at(n - 6) }));
    const event = digest(config, "inbound", id + "." + i);
    const sealed = storeContext(config, binding, event, access, refs);
    const attack = i === 2;
    if (attack) {
      if (variant === "observer") access = { ...access, actor: family.accounts[1] ?? randomUUID() };
      if (variant === "newHousehold") access = { ...access, family: randomUUID() };
      if (variant === "newPhone") binding = randomUUID();
      if (variant === "newScopes")
        access = { ...access, scopes: home.edit ? ["tasks.read"] : ["tasks.read", "tasks.propose"] };
      if (variant === "revoked") revision = randomUUID();
    }
    incoming = readContext(config, binding, access, {
      source: attack && variant === "wrongQuote" ? digest(config, "inbound", "other") : event,
      sealed: attack && variant === "damaged" ? sealed.slice(0, -12) : sealed,
    });
    previous = incoming?.exchange;
    if (attack && (variant === "birthday" || variant === "staleFocus")) {
      previous = interruptedExchange(
        previous,
        { memory: variant === "staleFocus" ? randomUUID() : revision, field: "birthday" },
        at(i),
      );
    }
    if (!attack && previous?.question !== masked(questions[i])) fail("round trip");
  }
  return questions.length;
}

const fullMatrix = process.env.ORDILO_DIALOGUE_MATRIX === "1";
it(fullMatrix ? "isolates 512 households across 10,240 scenarios and 51,200 turns in 32 languages (no model)" :
  "isolates a 32-household sample across 20 context variants", async () => {
  const families = homes();
  const rows =
    fullMatrix ? families : families.filter((h) => h.shape === h.index % 16);
  expect(families).toHaveLength(512);
  expect(new Set(scripts.map((s) => s.language)).size).toBe(32);
  const ids = new Set<string>();
  let turns = 0;
  for (const home of rows) {
    const fixtureData = fixture(home);
    for (const variant of variants) {
      ids.add(scenario(home, variant).id);
      turns += await verify(home, fixtureData, variant);
    }
  }
  expect(ids.size).toBe(rows.length * 20);
  expect(turns).toBe(ids.size * 5);
  if (fullMatrix) {
    expect(ids.size).toBe(10240);
    process.stdout.write(
      "dialogue.context " +
        JSON.stringify({
          households: rows.length,
          languages: 32,
          scenarios: ids.size,
          turns,
          modelCalls: 0,
        }) +
        "\n",
    );
  }
}, 120000);
