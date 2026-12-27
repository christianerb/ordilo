// @vitest-environment node
import { it, vi, expect, afterEach, beforeEach } from "vitest";
import { randomUUID, randomBytes } from "node:crypto";
import { familyPlannerReply, currentWeek, weekBriefing } from "../family-planner";
import { readContext, storeContext } from "../context";
import { digest } from "../config";
import type { Inbound } from "../messages";
import { encode, decode } from "@/lib/week/store";
import { emptyPlan } from "@/lib/week/model";

const cfg = {
  phoneId: "123",
  number: "49123456789",
  version: "v27.0",
  access: "",
  verify: "",
  secret: "",
  key: randomBytes(32).toString("hex"),
};
const actor = randomUUID(),
  family = randomUUID();
const auth = { actor, family, scopes: ["tasks.read", "tasks.propose"] };
const job = {
  id: 1,
  lease: randomUUID(),
  binding: randomUUID(),
  received_at: "2026-03-23T12:00:00Z",
  event_key: digest(cfg, "inbound", "a"),
};
const rpc = vi.fn();
const db = { rpc } as unknown as Parameters<typeof familyPlannerReply>[0];
const text = (text: string): Inbound => ({ to: cfg.number, command: "text", text, messageId: "a" });
let revision: string | null, sealed: string | null;
let prior: { source: string; sealed: string } | null;
beforeEach(() => {
  vi.stubEnv("FAMILY_MEMORY_KEY", cfg.key);
  vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING", "0");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_LOOP", "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", "1");
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", cfg.number);
  prior = null;
  revision = null;
  sealed = null;
  rpc.mockReset();
  rpc.mockImplementation(async (name, args) => {
    if (name === "wa_agent_context") return { data: prior };
    expect(name).toBe("family_week");
    expect(args).toMatchObject({ p_actor: actor, p_family: family, p_job: job.id, p_claim: job.lease });
    if (args.p_sealed) {
      expect(args.p_expected ?? null).toBe(revision);
      revision = randomUUID();
      sealed = args.p_sealed;
      return { data: { revision } };
    }
    return { data: { revision, sealed, legacy: null, duplicate: false } };
  });
});
afterEach(() => vi.unstubAllEnvs());
const turn = (msg: Inbound, event_key = job.event_key) =>
  familyPlannerReply(db, cfg, { ...job, event_key }, auth, msg);
async function list() {
  const first = await turn(text("Familieneinkauf: Eier, Milch"));
  expect(first?.text).toContain("Eier");
  expect(first?.private).toBe(true);
  expect(first?.buttons?.length).toBe(3);
  prior = {
    source: job.event_key,
    sealed: storeContext(cfg, job.binding, job.event_key, auth, first!.refs!),
  };
  expect(readContext(cfg, job.binding, auth, prior)).toBeUndefined();
  expect(prior.sealed).not.toContain("Milch");
  return {
    command: "button" as const,
    button: first!.buttons![0].id,
    to: cfg.number,
    text: "",
    context: "sent",
  };
}
it("binds a checkout to the actual encrypted reply and rejects taps after a second edit", async () => {
  const tap = await list();
  expect((await turn({ ...tap, button: tap.button + "x" }))?.text).toContain("nicht mehr aktuell");
  const next = await turn(tap, digest(cfg, "inbound", "b"));
  expect(next?.text).toContain("abgehakt");
  expect(
    rpc.mock.calls.find(([name, args]) => name === "wa_agent_context" && args.reply_to)?.[1].reply_to,
  ).toBe(digest(cfg, "sent", "sent"));
  expect(decode(family, { sealed, revision }).plan.manual).toHaveLength(1);
  expect((await turn(tap))?.text).toContain("nicht mehr aktuell");
  expect(await currentWeek(db, job, auth, { ...next!, to: cfg.number })).toBe(true);
  revision = randomUUID();
  expect(await currentWeek(db, job, auth, { ...next!, to: cfg.number })).toBe(false);
  rpc.mockResolvedValueOnce({ data: null });
  expect(await currentWeek(db, job, auth, { ...next!, to: cfg.number })).toBe(false);
});
it("never guesses a reply source or follows a forwarded or untrusted action", async () => {
  const tap = await list();
  rpc.mockClear();
  for (const input of [
    { ...tap, forwarded: true },
    { ...tap, context: undefined },
    { ...text("Eingekauft: Eier"), forwarded: true },
    { ...text("Eingekauft: Eier"), afterFile: randomUUID() },
  ])
    await turn(input);
  expect(rpc).not.toHaveBeenCalled();
  prior = null;
  expect((await turn(tap))?.text).toContain("nicht mehr aktuell");
  expect(await turn(text("Doch lieber Pasta"))).toBeUndefined();
  expect(await turn(text("Offene Aufgaben"))).toBeUndefined();
});
it("only adds the kitchen to an opted-in briefing", async () => {
  expect(await weekBriefing(db, job, auth, cfg.number, "2026-03-23", false)).toBeUndefined();
  const p = emptyPlan();
  p.briefings.push(actor);
  p.meals.push({
    day: "2026-03-23",
    recipe: "rice",
    slot: "Abend",
    people: 3,
    extra: 0,
    fixed: true,
    cooked: false,
  });
  sealed = encode(family, p);
  revision = randomUUID();
  expect((await weekBriefing(db, job, auth, cfg.number, "2026-03-23", false))?.text).toContain("Reis-Pfanne");
});
it("requires a deliberate share request and sends only a revocable guest link", async () => {
  const reply = await turn(text("Einkaufsliste"));
  expect(reply?.text).toContain("bereich=einkauf");
  expect(reply?.text).not.toContain("/einkauf#");
  rpc
    .mockResolvedValueOnce({ data: null })
    .mockResolvedValueOnce({ data: { active: true, expires: "2026-03-23T18:00:00Z" } });
  const guest = await turn(text("Einkaufsliste teilen"));
  expect(guest?.text).toContain("/einkauf#");
  expect(guest?.weekPass).toHaveLength(64);
  expect(guest?.text).not.toContain(guest!.weekPass!);
  expect(guest?.text).not.toContain(family);
  expect(guest?.text).not.toContain(actor);
  expect(rpc.mock.lastCall?.[1].p_action).toBe("issue");
  rpc.mockResolvedValueOnce({ data: null }).mockResolvedValueOnce({ data: { active: false } });
  expect((await turn(text("Einkaufslink sperren")))?.text).toContain("gesperrt");
  expect(rpc.mock.lastCall?.[1].p_action).toBe("revoke");
  rpc.mockClear();
  await turn({ ...text("Einkaufsliste teilen"), forwarded: true });
  expect(rpc).not.toHaveBeenCalled();
});
it("does not promote private qualifiers or another person's reply to a household action", async () => {
  const privateRequest = await turn(text("Familieneinkauf: Überraschung nur für mich"));
  expect(privateRequest?.text).toContain("nichts mit der Familie geteilt");
  expect(rpc).not.toHaveBeenCalled();
  const tap = await list();
  const other = { ...auth, actor: randomUUID() };
  const response = await familyPlannerReply(db, cfg, job, other, tap);
  expect(response?.text).toContain("nicht mehr aktuell");
  expect(decode(family, { sealed, revision }).plan.manual).toHaveLength(2);
});

it("keeps a read-only channel useful without issuing any family writes", async () => {
  const reader = { ...auth, scopes: ["tasks.read"] };
  const display = await familyPlannerReply(db, cfg, job, reader, text("Einkaufsliste"));
  expect(display?.text).toContain("Einkaufsliste");
  const reply = await familyPlannerReply(db, cfg, job, reader, text("Familieneinkauf: Reis"));
  expect(reply?.text).toContain("nichts gespeichert");
  expect(rpc.mock.calls.some(([name, params]) => name === "family_week" && params.p_sealed)).toBe(false);
});
it("does not apply yesterday's shopping positions after midnight in Berlin", async () => {
  const tap = await list();
  const tomorrow = { ...job, received_at: "2026-03-23T23:10:00Z", event_key: digest(cfg, "inbound", "b") };
  for (const msg of [tap, text("1 und 2")])
    expect((await familyPlannerReply(db, cfg, tomorrow, auth, msg))?.text).toContain("nicht mehr aktuell");
  revision = randomUUID();
  expect((await turn(text("Milch hab ich schon")))?.text).toContain("nicht mehr aktuell");
  expect(decode(family, { sealed, revision }).plan.manual).toHaveLength(2);
});
it("routes familiar shopping phrases to the same shared snapshot", async () => {
  await list();
  for (const phrase of [
    "Unsere Einkaufsliste",
    "Die Einkaufsliste",
    "Was steht auf unserer Einkaufsliste?",
    "Was müssen wir noch einkaufen?",
  ]) {
    expect((await turn(text(phrase)))?.text).toContain("Eier");
  }
  await turn(text("Eingekauft: Eier"));
  const next = await turn(text("Unsere Einkaufsliste"));
  expect(next?.text).toContain("Milch");
  expect(next?.text).not.toContain("Eier");
});
it("loads the actual calendar before displaying a ride undo", async () => {
  const tap = await list();
  const day = "2026-03-23";
  vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING", "1");
  const calendar = await import("@/lib/week/schedule");
  const schedule = vi.spyOn(calendar, "schedule").mockResolvedValue({
    members: [],
    events: [
      {
        id: randomUUID(),
        title: "Training",
        start: "17:00",
        end: "18:00",
        day,
        owner: null,
        location: null,
        attendees: [],
        document: null,
      },
    ],
  });
  prior = {
    source: job.event_key,
    sealed: storeContext(cfg, job.binding, job.event_key, auth, {
      visible: [],
      more: false,
      filter: { match: null, from: null, through: null },
      week: {
        day,
        slot: "Abend",
        view: "calendar",
        offset: 0,
        revision,
        legacy: null,
        choices: ["undo"],
        undo: JSON.stringify({ rides: [] }),
      },
    }),
  };
  try {
    const reply = await turn(tap, digest(cfg, "inbound", "undo"));
    expect(reply?.text).toContain("17:00 Training");
    expect(reply?.text).not.toContain("Keine Termine");
    expect(reply?.calendarRead).toBe(true);
  } finally {
    schedule.mockRestore();
  }
});

it.each([
  "Und frag bitte Ben, ob er Nuri abholt",
  "Dazu brauche ich den Elternbrief",
  "Noch ein Termin morgen um 18 Uhr",
  "Und bitte erinnere mich an den Zahnarzt",
  "Setz den Rückruf beim Hausarzt auf die Liste",
  "Und zwei Birnen",
  "Reis und Kaffee auf die Liste",
])("lets the agent resolve a new goal or a short addition after shopping · %s", async phrase => {
  await list();
  const before = sealed;
  expect(await turn(text(phrase))).toBeUndefined();
  expect(sealed).toBe(before);
});

it("only adds to the signed current shopping card when the model receives a quoted reply", async () => {
  vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", "0");
  await list();
  const msg = { ...text("Und zwei Birnen"), context: "sent" };
  const tool = { kind: "groceries", input: { action: "add" as const,
    items: [{ name: "Birnen", amount: 2, unit: "Stück" as const }] } } as const;
  const add = (input = msg) => familyPlannerReply(db, cfg, job, auth, input, false,
    { ...tool, input: { ...tool.input, items: [...tool.input.items] } });
  const reply = await add();
  expect(reply?.text).toContain("Birnen");
  expect(decode(family, { sealed, revision }).plan.manual.some(i => i.name === "Birnen")).toBe(false);
  const oldCard = prior;
  prior = { source: job.event_key, sealed: storeContext(cfg, job.binding, job.event_key, auth, reply!.refs!) };
  const button = { ...msg, command: "button" as const, text: "", button: reply!.buttons![0].id };
  expect((await turn({ ...button, button: button.button + "x" }))?.text).toContain("nicht mehr aktuell");
  expect((await turn({...button, button: reply!.buttons![1].id}))?.text).toContain("Verworfen");
  expect(decode(family, { sealed, revision }).plan.manual.some(i => i.name === "Birnen")).toBe(false);
  await turn(button, digest(cfg, "inbound", "accepted"));
  expect((await turn(button, digest(cfg, "inbound", "replay")))?.text).toContain("nicht mehr aktuell");
  prior = oldCard;
  expect(decode(family, { sealed, revision }).plan.manual.find(i => i.name === "Birnen")?.amount).toBe(2);
  const after = sealed;
  expect((await add())?.text).toContain("nicht mehr aktuell");
  prior = null;
  expect((await add())?.text).toContain("nicht mehr aktuell");
  expect(sealed).toBe(after);
});

it.each(["claim", "bought"] as const)("binds the %s preview to the original cart and latest card", async action => {
  vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING","0");
  await list();
  const original = sealed;
  const event = digest(cfg,"inbound",action);
  const review = await familyPlannerReply(db, cfg, {...job,event_key:event}, auth, text("Milch"), false, {
    kind:"groceries", input:{action,items:[{name:"Milch",unit:"Stück",amount:1}]}
  });
  expect(review?.text).toContain("Milch");
  expect(sealed).toBe(original);
  prior = {source:event,sealed:storeContext(cfg,job.binding,event,auth,review!.refs!)};
  for (const value of ["1", "1, 2"]) {
    const result = await turn(text(value), digest(cfg, "inbound", value));
    expect(result?.text).toContain("nummerierte Einkaufsliste");
    expect(sealed).toBe(original);
  }
  const tap = {command:"button" as const, to:cfg.number, button:review!.buttons![0].id, context:"card",text:""};
  rpc.mockResolvedValueOnce({data:prior}).mockResolvedValueOnce({data:{...prior,source:"newer"}});
  expect((await turn(tap))?.text).toContain("nicht mehr aktuell");
  expect((await familyPlannerReply(db,cfg,{...job,received_at:"2026-03-24T12:00:00Z"},auth,tap))?.text)
    .toContain("nicht mehr aktuell");
  expect(sealed).toBe(original);
  await turn(tap,digest(cfg,"inbound","confirmed"));
  expect(sealed).not.toBe(original);
  expect(rpc.mock.calls.filter(([name,args])=>name==="family_week"&&args.p_sealed)).toHaveLength(2);
});

it("requires a fresh tap for a meal plan and refuses a forged command, expired offer or changed cart", async () => {
  vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING","0");
  const review = await familyPlannerReply(db,cfg,job,auth,text("Planifier les repas"),false,{
    kind:"mealPlan", input:{action:"fill",day:null,slot:"Abend",minutes:null,diet:null,exclude:[],onlyStock:false}
  });
  expect(review?.buttons?.[0].title).toBe("Woche planen");
  const tap = {command:"button" as const, to:cfg.number, button:review!.buttons![0].id, context:"card",text:""};
  const refs = review!.refs!;
  const proposed = refs.week!.proposed!;
  const encodePreview=()=>({source:job.event_key,sealed:storeContext(cfg,job.binding,job.event_key,auth,refs)});
  const valid=encodePreview();
  proposed.expires = new Date(Date.now()-1000).toISOString();
  prior=encodePreview();
  expect((await turn(tap))?.text).toContain("nicht mehr aktuell");
  prior=valid;
  expect((await turn({...tap,button:"fw:0:bad"}))?.text).toContain("nicht mehr aktuell");
  expect(sealed).toBeNull();
  await turn(tap,digest(cfg,"inbound","confirmed"));
  expect(decode(family,{sealed,revision}).plan.meals.length).toBeGreaterThan(0);
});

it("continues a conversation across a local list lookup without carrying tool answers or a new clock", async () => {
  const { resumeAfterLookup } = await import("../context");
  const { conversationWindow, remember } = await import("@/lib/agent/conversation");
  const memory = randomUUID();
  const exchange = remember("旅先は京都。mail@test.de", "Private tool reply", memory);
  const started = "2026-03-23T11:40:00.000Z";
  exchange.exchange.received = started;
  prior = { source: job.event_key, sealed: storeContext(cfg, job.binding, job.event_key, auth, exchange) };
  const lookup = await turn(text("Einkaufsliste"));
  expect(lookup?.refs?.interrupted?.earlierOnly).toBe(true);
  const source = digest(cfg, "inbound", "b");
  prior = { source, sealed: storeContext(cfg, job.binding, source, auth, lookup!.refs!) };
  const earlier = resumeAfterLookup(cfg, job.binding, auth, prior, job.received_at);
  expect(earlier?.received).toBe(started);
  expect(earlier?.question).toContain("京都");
  expect(JSON.stringify(earlier)).not.toMatch(/mail@test|Private tool reply|Einkaufsliste|choices/u);
  const window = conversationWindow(earlier, memory, job.received_at);
  expect(window.previous).toBeUndefined();
  expect(window.earlier).toHaveLength(1);
  expect(conversationWindow(earlier, randomUUID(), job.received_at).earlier).toBeUndefined();
  expect(resumeAfterLookup(cfg, job.binding, auth, prior, "2026-03-23T12:10:00.000Z")).toBeUndefined();
  for (const other of [{ actor: randomUUID() }, { family: randomUUID() }, { scopes: ["tasks.read"] }])
    expect(
      resumeAfterLookup(cfg, job.binding, { ...auth, ...other }, prior, job.received_at),
    ).toBeUndefined();
  expect(resumeAfterLookup(cfg, randomUUID(), auth, prior, job.received_at)).toBeUndefined();
  expect((await turn(text("Familieneinkauf: Eier")))?.refs?.interrupted).toBeUndefined();
});
