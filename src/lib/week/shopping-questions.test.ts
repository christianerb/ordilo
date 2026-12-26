// @vitest-environment node
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { begin, converse } from "./conversation";
import { emptyPlan, planner } from "./model";
import { candidate, focus, type Focus } from "./talk";
import { reminders } from "./tips";

const anna = randomUUID(),
  ben = randomUUID();
const members = [
  { id: randomUUID(), account: anna, name: "Anna" },
  { id: randomUUID(), account: ben, name: "Ben" },
];
const today = "2026-03-23";
const ctx = (actor: string) => ({ actor, id: randomUUID(), start: today, today, events: [], members });

function family(names = true) {
  let plan = emptyPlan();
  const threads = new Map<string, Focus>();
  function send(actor: string, raw: string, button?: string) {
    const prior = threads.get(actor);
    if (!button) expect(candidate(raw), raw).toBeTruthy();
    const start = begin(raw, today, prior, button).day;
    const out = converse(
      plan,
      { ...ctx(actor), start, members: names ? members : [] },
      raw,
      true,
      prior,
      button,
    );
    if (!out) throw Error("No answer to " + raw);
    if (!out.changed) expect(out.plan).toEqual(plan);
    expect(out.text).not.toMatch(
      /Position|vergeben|vorgemerkt|reserviert|aktiviert|Perfekt!|Super!|Großartig!/iu,
    );
    expect(out.text).not.toContain(anna);
    expect(out.text).not.toContain(ben);
    if (out.compact) expect(out.text).not.toMatch(/Live öffnen|Schreib|https?:|„Milch hab/iu);
    plan = planner.parse(out.plan);
    threads.set(
      actor,
      focus.parse({
        ...out.card,
        asOf: today,
        revision: null,
        legacy: null,
        choices: out.choices.map((x) => x[1]),
        undo: out.undo,
      }),
    );
    return out;
  }
  send(anna, "Familieneinkauf: Milch, Brot, Birnen");
  send(ben, "Einkaufsliste");
  send(anna, "Ich übernehme die Milch");
  return { send, threads, plan: () => plan };
}

describe("two private chats, one family cart", () => {
  it.each(["button", "text"])("offers a real alternative and waits for Ben's %s", (mode) => {
    const { send, plan } = family();
    const before = structuredClone(plan());
    const offer = send(ben, "Ich übernehme die Milch");
    expect(offer.text).toBe("Anna bringt schon Milch mit. Kannst du stattdessen Brot besorgen?");
    expect(offer.choices[0][0]).toBe("Ja, mach ich");
    expect(plan()).toEqual(before);
    const reply = mode === "button" ? send(ben, "", offer.choices[0][1]) : send(ben, "Ja, mach ich.");
    expect(reply.text).toBe("Dann bringst du Brot mit.");
    expect(send(anna, "Und Brot?").text).toContain("Ben bringt schon Brot mit.");
    expect(send(ben, "Und wer kauft Milch?").text).toContain("Anna");
    expect(plan().claims).toHaveLength(2);
  });
  it("does not give away a name, an already assigned product, or an imagined next step", () => {
    const { send } = family(false);
    send(anna, "Ich übernehme Brot und Birnen");
    const out = send(ben, "Ich übernehme Milch");
    expect(out.text).toBe("Jemand aus der Familie bringt schon Milch mit.");
    expect(out.choices.flat()).not.toContain("Ja, mach ich");
    expect(send(ben, "Wer kauft die Milch?").text).not.toMatch(/Anna|Ben/);
  });
  it("does not split a contested request into partial writes", () => {
    const { send, plan } = family();
    expect(send(ben, "Ich übernehme Brot und Milch").text).toContain("so gelassen");
    expect(plan().claims).toHaveLength(1);
    expect(send(anna, "Was ist noch frei?").text).toContain("Brot und Birnen");
  });
  it("rejects a stale offer after takeover and at midnight", () => {
    const { send, plan, threads } = family();
    const offer = send(ben, "Ich übernehme Milch").choices[0][1];
    const prior = threads.get(ben)!;
    expect(() => converse(plan(), { ...ctx(ben), today: "2026-03-24" }, "", true, prior, offer)).toThrow(
      "geändert",
    );
    send(anna, "Ich übernehme Brot");
    expect(() => send(ben, "", offer)).toThrow("geändert");
    expect(plan().claims.every((row) => row.actor === anna)).toBe(true);
  });
  it("answers from the latest list and stops suggesting completed work", () => {
    const { send, plan } = family();
    const atStore = send(ben, "Ich steh im Supermarkt, was fehlt noch?");
    expect(atStore.text).toContain("Brot und Birnen");
    expect(atStore.text).not.toContain("Milch");
    expect(() => send(ben, "1")).toThrow("nummerierte");
    send(ben, "Ich übernehme Brot");
    expect(reminders(plan(), ctx(ben), today, true).join(" ")).toContain("Brot");
    expect(reminders(plan(), ctx(anna), today, true).join(" ")).not.toContain("Brot");
    send(ben, "Brot hab ich schon");
    expect(send(anna, "Wer kauft Brot?").text).toBe("Brot habt ihr heute schon besorgt.");
    expect(reminders(plan(), ctx(ben), today, true).join(" ")).not.toContain("Brot");
    expect(send(ben, "Was kaufe ich?").text).not.toContain("Brot");
    send(anna, "Milch und Birnen hab ich schon");
    expect(send(ben, "Was ist noch frei?").text).not.toMatch(/Milch|Brot|Birne|übernehmen/);
  });
  it("distinguishes an unknown stock level from a recorded amount", () => {
    const { send } = family();
    expect(send(ben, "Und haben wir Reis?").text).toContain("weiß ich gerade nicht");
    send(anna, "Vorrat + 500 g Reis");
    expect(send(ben, "Haben wir noch Reis?").text).toBe("Laut eurer Vorratsliste habt ihr noch 500 g Reis.");
  });
  it.each(["Haben wir Reis im Vorrat?", "Haben wir Reis zu Hause?", "Haben wir noch Reis da?"])(
    "separates the product from the location in %s",
    (question) => {
      const { send, threads } = family();
      send(anna, "Vorrat + 500 g Reis");
      threads.delete(ben);
      expect(candidate(question)).toBe("direct");
      expect(send(ben, question)).toMatchObject({
        changed: false,
        text: "Laut eurer Vorratsliste habt ihr noch 500 g Reis.",
      });
    },
  );
  it.each([
    "Ich kaufe Milch?",
    "Ich übernehme Brot?",
    "Brot hab ich schon?",
    "Ich habe Brot gekauft?",
    "Ja, mach ich.",
    "Und morgen?",
  ])("never writes from %s", (raw) => {
    const { plan, threads } = family();
    const result = converse(plan(), ctx(ben), raw, true, threads.get(ben));
    expect(result?.changed).toBeFalsy();
  });
});
