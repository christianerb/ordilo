// @vitest-environment node
import { it, expect, vi, afterEach } from "vitest";
import { randomUUID, randomBytes } from "node:crypto";
import { emptyPlan, planner } from "./model";
import { begin, converse } from "./conversation";
import { focus, type Focus } from "./talk";
import { apply } from "./actions";
import { weekView } from "./view";
import { recent } from "./household";
import { shoppingAnswer } from "./shopping-questions";
import { keyFor, parseFood } from "./food";
import { encode, type Db } from "./store";
import { guestCart } from "./links";
import { berlinDay } from "@/lib/berlin-date";

const today = berlinDay(),
  anna = randomUUID(),
  ben = randomUUID();
const members = [
  { id: randomUUID(), account: anna, name: "Anna" },
  { id: randomUUID(), account: ben, name: "Ben" },
];
const ctx = (actor: string) => ({ today, start: today, id: randomUUID(), actor, events: [], members });
afterEach(() => vi.unstubAllEnvs());

it("distinguishes a weekly buyer from an empty list and per-item assignments", () => {
  const plan = emptyPlan();
  const scope = shoppingAnswer(plan, ctx(anna), { kind: "all" });
  expect(scope?.note).toContain("Einkaufsliste ist leer");
  expect(scope?.note).toContain("Wer den ganzen Wocheneinkauf übernimmt, steht dort nicht");
  expect(shoppingAnswer(plan, ctx(anna), { kind: "free" })?.note).not.toContain("Wocheneinkauf");
  expect(scope?.cmd).toBeUndefined();
});

it("separates the personal follow-up and briefing from public commitments and shopping", async () => {
  vi.stubEnv("FAMILY_MEMORY_KEY", randomBytes(32).toString("hex"));
  let plan = emptyPlan();
  const threads = new Map<string, Focus>();
  function send(actor: string, text: string) {
    const prior = threads.get(actor);
    const answer = converse(plan, { ...ctx(actor), start: begin(text, today, prior).day }, text, true, prior);
    if (!answer) throw new Error("Missing answer for " + text);
    plan = planner.parse(answer.plan);
    threads.set(actor, focus.parse({ ...answer.card, revision: null, legacy: null, choices: [] }));
    return answer.text;
  }
  send(anna, "Familieneinkauf: Milch, Brot, Birnen");
  send(ben, "Essensbriefing an");
  expect(plan.briefings).toEqual([ben]);
  expect(recent(plan, members, anna)).not.toContain("Briefing");
  for (const question of ["Und Dienstag?", "Und wer kauft Milch?", "Und haben wir Reis?"]) {
    const answer = converse(plan, ctx(anna), question, true, threads.get(anna));
    expect(answer?.changed).toBeFalsy();
  }
  send(anna, "Ich übernehme Milch und Brot");
  const split = send(ben, "Wer kauft was?");
  expect(split).toContain("Anna · Milch");
  expect(split).toContain("Wer den ganzen Wocheneinkauf übernimmt, steht dort nicht");
  expect(send(ben, "Ich übernehme Milch")).toContain("Anna bringt schon Milch mit.");
  expect(() => send(ben, "Streich Milch")).toThrow(/übernommen/);
  expect(send(ben, "Was ist noch frei?")).toContain("Birnen");
  const state = weekView({ plan, revision: null, legacy: null, duplicate: false }, ctx(anna));
  expect(state.cart.list.filter((r) => r.mine)).toHaveLength(2);
  expect(state.briefing).toBe(false);
  expect(JSON.stringify(state)).not.toContain(ben);
  const family = randomUUID();
  const db = {
    rpc: async () => ({
      data: {
        family,
        through: today,
        expires: "later",
        revision: randomUUID(),
        sealed: encode(family, plan),
      },
    }),
  } as unknown as Db;
  const limited = await guestCart(db, "f".repeat(64));
  expect(limited.items.map((i) => i.label)).toEqual(["Birnen"]);
  expect(JSON.stringify(limited)).not.toContain("Anna");
  send(anna, "Ich gebe Brot wieder frei");
  send(ben, "Ich übernehme Brot");
  send(anna, "Milch hab ich schon");
  expect(plan.claims).toHaveLength(1);
  expect(send(anna, "Familienverlauf")).toContain("Ben · Einkauf übernommen");
});
it("never learns an actor identity from arbitrary text and bounds the household history", () => {
  const p = emptyPlan();
  for (let i = 0; i < 60; i++) apply(p, { type: "settings", value: p.settings }, ctx(anna));
  expect(p.changes).toHaveLength(50);
  expect(recent(p, [], ben)).toContain("Familienmitglied");
  expect(recent(p, [], ben)).not.toContain(anna);
});
it("keeps the unpaid remainder reserved and out of the guest cart", async () => {
  vi.stubEnv("FAMILY_MEMORY_KEY", randomBytes(32).toString("hex"));
  const plan = emptyPlan();
  const milk = parseFood("2 l Milch");
  apply(plan, { type: "add", items: [milk] }, ctx(anna));
  apply(plan, { type: "claim", keys: [keyFor(milk)], release: false }, ctx(anna));
  const buy = () =>
    apply(
      plan,
      {
        type: "receipt",
        value: { store: "Markt", day: today, lines: [{ ...parseFood("1 l Milch"), cents: 120 }] },
      },
      ctx(ben),
    );
  buy();
  expect(plan.manual[0].amount).toBe(1000);
  expect(plan.claims[0].actor).toBe(anna);
  const family = randomUUID();
  const db = {
    rpc: async () => ({
      data: {
        family,
        through: today,
        expires: "later",
        revision: randomUUID(),
        sealed: encode(family, plan),
      },
    }),
  } as unknown as Db;
  expect((await guestCart(db, "f".repeat(64))).items).toEqual([]);
  buy();
  expect(plan.manual).toEqual([]);
  expect(plan.claims).toEqual([]);
});
