// @vitest-environment node
import { it, vi, expect, afterEach, beforeEach } from "vitest";
import { randomUUID, randomBytes } from "node:crypto";
import { familyPlannerReply, currentWeek, weekBriefing } from "../family-planner";
import { readContext, readWeekContext, storeContext } from "../context";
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
    // These planner-only fixtures do not grant an optional note read.
    if (name === "wa_memory_read") return { data: null };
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
async function approved(names: string[], event = job.event_key, action: "add" | "bought" = "add") {
  const request = (action === "add" ? "Familieneinkauf: " : "Eingekauft: ") + names.join(", ");
  const source = digest(cfg, "inbound", "preview-" + event);
  const items = names.map(name => ({ name, amount: 1, unit: "Stück" as const }));
  const original = prior;
  const disable = process.env.ORDILO_AGENT_FAMILY_READ_BINDING;
  vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", "0");
  try {
    const preview = await familyPlannerReply(db, cfg, { ...job, event_key: source }, auth, text(request), false,
      { kind: "groceries", input: { action, items } });
    expect(preview?.refs?.week?.proposed).toBeDefined();
    prior = { source, sealed: storeContext(cfg, job.binding, source, auth, preview!.refs!) };
    return await turn({ command: "button", button: preview!.buttons![0].id, to: cfg.number, text: "", context: "sent" }, event);
  } finally {
    prior = original;
    vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", disable);
  }
}

it.each(["Familieneinkauf: Milch, nein Hafermilch", "Einkauf + bread, actually oats",
  "Familieneinkauf: Milch, don't share this", "Eingekauft: Eier, ach doch nicht"])(
  "never treats prose after a label as a committed edit: %s", async body => {
    expect(await turn(text(body))).toBeUndefined();
    expect(rpc).not.toHaveBeenCalled();
  });

it("shows only the corrected product and saves nothing before a tap", async () => {
  vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", "0");
  const result = await familyPlannerReply(db, cfg, job, auth, text("Familieneinkauf: Milch, nein Hafermilch"), false,
    { kind: "groceries", input: { action: "add", items: [{name:"Hafermilch",amount:1,unit:"Stück"}] } });
  expect(result?.refs?.week?.proposed?.edit).toMatchObject({ type: "add", items: [{ name: "Hafermilch" }] });
  expect(sealed).toBeNull();
});

async function list(index=0) {
  const first = await approved(["Eier", "Milch"]);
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
    button: first!.buttons![index].id,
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
  expect(await turn(text("Teile unsere Einkaufsliste"))).toBeUndefined();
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
  vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", "0");
  const reply = await familyPlannerReply(db, cfg, job, reader, text("Familieneinkauf: Reis"), false,
    {kind:"groceries", input:{action:"add", items:[{name:"Reis", amount:1, unit:"Stück"}]}});
  expect(reply?.text).toContain("nichts gespeichert");
  expect(rpc.mock.calls.some(([name, params]) => name === "family_week" && params.p_sealed)).toBe(false);
});
it("does not apply yesterday's shopping positions after midnight in Berlin", async () => {
  const tap = await list();
  const tomorrow = { ...job, received_at: "2026-03-23T23:10:00Z", event_key: digest(cfg, "inbound", "b") };
  for (const msg of [tap, text("1 und 2")])
    expect((await familyPlannerReply(db, cfg, tomorrow, auth, msg))?.text).toContain("nicht mehr aktuell");
  revision = randomUUID();
  expect(await turn(text("Milch hab ich schon"))).toBeUndefined();
  // A stale quoted read cannot become a write just because the model understood it.
  const quoted = await familyPlannerReply(db,cfg,job,auth,{...text("Milch hab ich schon"),context:"card"},false,
    {kind:"groceries",input:{action:"bought",items:[{name:"Milch",amount:1,unit:"Stück"}]}});
  expect(quoted?.text).toContain("nicht mehr aktuell");
  expect(decode(family, { sealed, revision }).plan.manual).toHaveLength(2);
});
it("reads the same shared snapshot for model-planned shopping requests", async () => {
  vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", "0");
  await list();
  for (const phrase of [
    "Unsere Einkaufsliste",
    "Die Einkaufsliste",
    "Was steht auf unserer Einkaufsliste?",
    "Was müssen wir noch einkaufen?",
  ]) {
    expect(await turn(text(phrase))).toBeUndefined();
    const planned = await familyPlannerReply(db,cfg,job,auth,text(phrase),false,
      {kind:"groceries",input:{action:"list",items:[]}});
    expect(planned?.text).toContain("Eier");
  }
  await approved(["Eier"], job.event_key, "bought");
  const next = await turn(text("Einkaufsliste"));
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
  exchange.exchange.language = "ja";
  prior = { source: job.event_key, sealed: storeContext(cfg, job.binding, job.event_key, auth, exchange) };
  const lookup = await turn(text("Einkaufsliste"));
  expect(lookup?.refs?.interrupted?.earlierOnly).toBe(true);
  const source = digest(cfg, "inbound", "b");
  prior = { source, sealed: storeContext(cfg, job.binding, source, auth, lookup!.refs!) };
  const earlier = resumeAfterLookup(cfg, job.binding, auth, prior, job.received_at);
  expect(earlier?.received).toBe(started);
  expect(earlier?.question).toContain("京都");
  expect(earlier?.language).toBe("ja");
  expect(JSON.stringify(earlier)).not.toMatch(/mail@test|Private tool reply|Einkaufsliste|choices/u);
  const window = conversationWindow(earlier, memory, job.received_at);
  expect(window.previous).toBeUndefined();
  expect(window.earlier).toHaveLength(1);
  expect(window.language).toBe("ja");
  expect(conversationWindow(earlier, randomUUID(), job.received_at).language).toBeUndefined();
  expect(conversationWindow(earlier, randomUUID(), job.received_at).earlier).toBeUndefined();
  expect(resumeAfterLookup(cfg, job.binding, auth, prior, "2026-03-23T12:10:00.000Z")).toBeUndefined();
  for (const other of [{ actor: randomUUID() }, { family: randomUUID() }, { scopes: ["tasks.read"] }])
    expect(
      resumeAfterLookup(cfg, job.binding, { ...auth, ...other }, prior, job.received_at),
    ).toBeUndefined();
  expect(resumeAfterLookup(cfg, randomUUID(), auth, prior, job.received_at)).toBeUndefined();
  expect((await approved(["Eier"]))?.refs?.interrupted).toBeUndefined();
});

const mia=randomUUID(), me=randomUUID(), event=randomUUID();
const tomorrow="2026-03-24";
const pickup={followUp:false,leg:"collect",stance:"self_commit",day:tomorrow,when:"mañana",person:"Mia",event:null} as const;
async function withRide() {
  vi.useFakeTimers();vi.setSystemTime(new Date(job.received_at));
  vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING","1");
  vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING","1");
  const calendar=await import("@/lib/week/schedule");
  const entry={id:event,day:tomorrow,title:"Turnen",attendees:[mia],start:"12:00",end:"13:00",
    owner:null,location:null,document:null};
  const data={members:[{id:me,account:actor,name:"Ada"},{id:mia,name:"Mia"}],events:[entry]};
  const mock=vi.spyOn(calendar,"schedule").mockImplementation(async()=>structuredClone(data));
  return {data,mock};
}
async function previewRide() {
  const result=await familyPlannerReply(db,cfg,job,auth,text("Recojo a Mia mañana"),false,{kind:"ridePlan",input:pickup});
  expect(result?.text).toContain("Abholen · Mia · Turnen");
  expect(result?.text).toContain("13:00");
  expect(result?.buttons?.[0].title).toBe("Ich übernehme");
  expect(sealed).toBeNull();
  prior={source:job.event_key,sealed:storeContext(cfg,job.binding,job.event_key,auth,result!.refs!)};
  // Three letters can occur by chance in a sealed payload. Check the
  // protected record and its actual access boundary instead.
  expect(prior.sealed).not.toContain('"person":"Mia"');
  expect(readWeekContext(cfg, job.binding, auth, prior)?.week.pendingRide?.passenger).toBe(mia);
  expect(readWeekContext(cfg, job.binding, { ...auth, actor: randomUUID() }, prior)).toBeUndefined();
  return {command:"button" as const, to:cfg.number, text:"",context:"sent",button:result!.buttons![0].id};
}
it("binds a multilingual pickup to an authorized person, scope, occurrence, expiry and week revision",async()=>{
  const {mock}=await withRide();
  try{
    const tap=await previewRide();
    expect((await turn({...tap,button:tap.button+"f"}))?.text).toContain("aktuell");
    await turn(text("sí"));
    await familyPlannerReply(db,cfg,job,{...auth,scopes:["tasks.read"]},tap);
    vi.advanceTimersByTime(600001);
    await turn(tap);
    vi.setSystemTime(new Date(job.received_at));
    expect(sealed).toBeNull();
    const done=await turn(tap,digest(cfg,"inbound","b"));
    expect(done?.text).toContain("Gespeichert");
    expect(decode(family,{sealed,revision}).plan.rides).toEqual([{event,day:tomorrow,collect:me,bring:null,travel:0,pack:[]}]);
    expect((await turn(tap))?.text).toContain("aktuell");
  }finally{mock.mockRestore();vi.useRealTimers()}
});
it.each(["title","time","attendees","account","names","calendar","revision","double"])("does not apply an obsolete pickup after a change to %s",async(field)=>{
  const {data,mock}=await withRide();
  try{
    const tap=await previewRide();
    if(field==="title") data.events[0].title="Lesen";
    if(field==="time") data.events[0].end="13:10";
    if(field==="attendees") data.events[0].attendees=[];
    if(field==="account") data.members[0].account=randomUUID();
    if(field==="names") vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING","0");
    if(field==="calendar") vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING","0");
    if(field==="revision") {revision=randomUUID();sealed=encode(family,emptyPlan())}
    const before=sealed;
    if(field==="double") data.events.push({...data.events[0],id:randomUUID()});
    const result=await turn(tap,digest(cfg,"inbound","second"));
    expect(result?.text).not.toContain("Gespeichert");
    expect(sealed).toBe(before);
  }finally{mock.mockRestore();vi.useRealTimers()}
});
it("keeps a short answer to a live ride question out of calendar navigation", async () => {
  const { mock } = await withRide();
  try {
    const ask = await familyPlannerReply(db, cfg, job, auth, text("Recojo a Mia"), false,
      { kind:"ridePlan", input:{ ...pickup, when:null, day:null } });
    prior = { source:job.event_key, sealed:storeContext(cfg, job.binding, job.event_key, auth, ask!.refs!) };
    const next = text("morgen");
    expect(await turn(next)).toBeUndefined();
    const card = await familyPlannerReply(db, cfg, job, auth, next, false,
      { kind:"ridePlan", input:{ ...pickup, when:next.text, person:null, followUp:true } });
    expect(card?.refs?.week?.pendingRide?.passenger).toBe(mia);
    expect(sealed).toBeNull();
    vi.advanceTimersByTime(600001);
    expect(await turn(next)).toBeUndefined();
    const expired = await familyPlannerReply(db,cfg,job,auth,next,false,
      {kind:"ridePlan",input:{...pickup,when:next.text,person:null,followUp:true}});
    expect(expired?.refs?.week?.pendingRide).toBeUndefined();
  } finally { mock.mockRestore(); vi.useRealTimers(); }
});

it("completes just the missing date from a second turn and re-reads the plan", async()=>{
  const {mock}=await withRide();
  try{
    const ask=await familyPlannerReply(db,cfg,job,auth,text("Recojo a Mia"),false,{kind:"ridePlan",input:{...pickup,when:null,day:null}});
    expect(ask?.text).toBe("An welchem Tag?");
    prior={source:job.event_key,sealed:storeContext(cfg,job.binding,job.event_key,auth,ask!.refs!)};
    const out=await familyPlannerReply(db,cfg,job,auth,text("mañana"),false,{kind:"ridePlan",input:{...pickup,person:null,followUp:true}});
    expect(out?.text).toContain("Mia · Turnen");
    expect(out?.refs?.week?.pendingRide?.passenger).toBe(mia);
    expect(sealed).toBeNull();
  }finally{mock.mockRestore();vi.useRealTimers()}
});

it.each(["status","conditional","negated","reported"] as const)("never offers to drive on %s",async stance=>{
  const {mock}=await withRide();
  try{
    const reply=await familyPlannerReply(db,cfg,job,auth,text("Mia mañana"),false,{kind:"ridePlan",input:{...pickup,stance}});
    expect(reply?.text).toContain("Noch offen");
    expect(reply?.buttons).toBeUndefined();
    expect(reply?.refs?.week?.pendingRide).toBeUndefined();
    expect(sealed).toBeNull();
  }finally{mock.mockRestore();vi.useRealTimers()}
});
it("never substitutes a new passenger or an implicit date and cannot use a past question for a new promise",async()=>{
  const {mock}=await withRide();
  try{
    const ask=await familyPlannerReply(db,cfg,job,auth,text("Recojo a Mia"),false,{kind:"ridePlan",input:{...pickup,stance:"conditional",when:null,day:null}});
    prior={source:job.event_key,sealed:storeContext(cfg,job.binding,job.event_key,auth,ask!.refs!)};
    for (const [body,input] of [
      ["mañana",{...pickup,person:null,followUp:true}],
      ["Recojo a Luis mañana",pickup],
      ["Recojo a Mia",{...pickup,when:null}],
      ["Mia mañana",{...pickup,followUp:true}],
    ] as const){
      const result=await familyPlannerReply(db,cfg,job,auth,text(body),false,{kind:"ridePlan",input});
      expect(result?.buttons).toBeUndefined();
    }
    await turn(text("Ich hole Mia morgen vom Turnen ab"));
    expect(sealed).toBeNull();
  }finally{mock.mockRestore();vi.useRealTimers()}
});
it("keeps a different driver and releases only an explicitly confirmed own assignment",async()=>{
  const {mock,data}=await withRide();
  try {
    const other=randomUUID();
    data.members.push({id:other,name:"Sam"});
    const plan=emptyPlan();
    plan.rides=[{event,day:tomorrow,bring:other,collect:other,travel:10,pack:["Tasche"]}];
    revision=randomUUID();sealed=encode(family,plan);
    const offer=()=>familyPlannerReply(db,cfg,job,auth,text("Mia mañana"),false,{kind:"ridePlan",input:{...pickup,stance:"self_withdraw"}});
    expect((await offer())?.buttons).toBeUndefined();
    plan.rides[0].collect=me;
    revision=randomUUID();sealed=encode(family,plan);
    const review=await offer();
    expect(review?.buttons?.[0].title).toBe("Fahrt abgeben");
    prior={source:job.event_key,sealed:storeContext(cfg,job.binding,job.event_key,auth,review!.refs!)};
    const tap={command:"button" as const,to:cfg.number,context:"sent",text:"",button:review!.buttons![0].id};
    await turn(tap,digest(cfg,"inbound","release"));
    expect(decode(family,{sealed,revision}).plan.rides).toEqual([{...plan.rides[0],collect:null}]);
  }finally{mock.mockRestore();vi.useRealTimers()}
});
it("cannot accept an old preview after the actual pickup time or a superseding card",async()=>{
  const {mock}=await withRide();
  try{
    vi.setSystemTime(new Date("2026-03-24T11:59:30Z"));
    const tap=await previewRide();
    rpc.mockResolvedValueOnce({data:prior}).mockResolvedValueOnce({data:{...prior,source:"new"}});
    expect((await turn(tap))?.text).toContain("nicht mehr aktuell");
    vi.advanceTimersByTime(60000);
    await turn(tap);
    expect(sealed).toBeNull();
  }finally{mock.mockRestore();vi.useRealTimers()}
});
it("reads a ride after its time and on an earlier day but never changes it",async()=>{
  const {mock,data}=await withRide();
  try{
    data.members.push({id:randomUUID(),name:"Sam"});
    const plan=emptyPlan();
    plan.rides=[{event,day:tomorrow,bring:null,collect:data.members[2].id,travel:0,pack:[]}];
    revision=randomUUID();sealed=encode(family,plan);
    const before=sealed;
    const ask=(stance:"status"|"conditional"|"reported"|"negated"|"self_commit"|"self_withdraw",received:string)=>
      familyPlannerReply(db,cfg,{...job,received_at:received},auth,text("Mia mañana"),false,{kind:"ridePlan",input:{...pickup,stance}});
    for(const received of ["2026-03-24T12:05:00Z","2026-03-25T09:00:00Z"]){
      vi.setSystemTime(new Date(received));
      for(const stance of ["status","conditional","reported","negated"] as const){
        const reply=await ask(stance,received);
        expect(reply?.text).toContain("Turnen");
        expect(reply?.text).toContain("Sam");
        expect(reply?.buttons).toBeUndefined();
      }
    }
    for(const [stance,driver] of [["self_commit",null],["self_withdraw",me]] as const){
      plan.rides[0].collect=driver;
      revision=randomUUID();sealed=encode(family,plan);
      for(const received of ["2026-03-24T12:00:00Z","2026-03-25T09:00:00Z"]){
        vi.setSystemTime(new Date(received));
        const reply=await ask(stance,received);
        expect(reply?.text).toContain("nichts geändert");
        expect(reply?.buttons).toBeUndefined();
      }
    }
    expect(sealed).not.toBe(before);
    expect(rpc.mock.calls.some(([,args])=>args.p_sealed)).toBe(false);
  }finally{mock.mockRestore();vi.useRealTimers()}
});
it("says when no event matches instead of asking which one",async()=>{
  const {mock,data}=await withRide();
  try{
    data.events=[];
    const reply=await familyPlannerReply(db,cfg,job,auth,text("Recojo a Mia mañana"),false,{kind:"ridePlan",input:pickup});
    expect(reply?.text).toBe("An dem Tag finde ich dafür keinen passenden Termin.");
    expect(reply?.refs?.week?.rideQuestion).toBeUndefined();
    expect(reply?.buttons).toBeUndefined();
    data.events=[1,2].map(()=>({id:randomUUID(),day:tomorrow,title:"Turnen",attendees:[mia],start:"12:00",end:"13:00",
      owner:null,location:null,document:null}));
    const which=await familyPlannerReply(db,cfg,job,auth,text("Recojo a Mia mañana"),false,{kind:"ridePlan",input:pickup});
    expect(which?.text).toBe("Zu welchem Termin?");
    expect(which?.refs?.week?.rideQuestion?.missing).toBe("event");
  }finally{mock.mockRestore();vi.useRealTimers()}
});
it("keeps exact shopping commands on the shared week list while a ride question is open",async()=>{
  const {mock}=await withRide();
  try{
    const ask=await familyPlannerReply(db,cfg,job,auth,text("Recojo a Mia"),false,{kind:"ridePlan",input:{...pickup,when:null,day:null}});
    prior={source:job.event_key,sealed:storeContext(cfg,job.binding,job.event_key,auth,ask!.refs!)};
    expect((await approved(["Milch"]))?.text).toContain("Milch");
    expect(decode(family,{sealed,revision}).plan.manual.map(item=>item.name)).toEqual(["Milch"]);
    expect((await turn(text("Einkaufsliste")))?.text).toContain("Milch");
    for(const free of ["Zum Einkaufen am Freitag","morgen"])expect(await turn(text(free))).toBeUndefined();
  }finally{mock.mockRestore();vi.useRealTimers()}
});

it.each(["portions","briefing","school"] as const)("previews and binds a %s change to the current plan", async action => {
  const day = "2026-03-24";
  const member = randomUUID();
  const school = action === "school";
  vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING",school ? "1" : "0");
  vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING",school ? "1" : "0");
  const calendar = await import("@/lib/week/schedule");
  const schedule = vi.spyOn(calendar,"schedule").mockResolvedValue({
    members:[{name:"Aya",id:member}], events:[],
  });
  const operation = action === "portions" ? { action, people:6, day } :
    action === "briefing" ? {action, enabled:true} :
    { action, person:"Aya",from:day,start:"08:00",end:"13:15",subjects:["Sport"],pack:["Bag"] };
  const msg = text(action === "portions" ? "Somos seis el martes" :
    action === "briefing" ? "Inclure les repas dans mon briefing" : "Aya on Tuesday 08:00–13:15 Sport, bring Bag");
  try {
    expect(await turn(msg)).toBeUndefined();
    const card = await familyPlannerReply(db,cfg,job,auth,msg,false,{kind:"weekPlan",input:{operation}});
    expect(card?.buttons).toHaveLength(2);
    expect(card?.text).toContain(school ? "Aya" : action === "portions" ? "6" : "Essensplan");
    expect(sealed).toBeNull();
    prior = {source:job.event_key,sealed:storeContext(cfg,job.binding,job.event_key,auth,card!.refs!)};
    const tap = {command:"button" as const, to:cfg.number, button:card!.buttons![0].id, context:"card",text:""};
    if (school) {
      vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING","0");
      expect((await turn(tap))?.text).toContain("nicht mehr aktuell");
      expect(sealed).toBeNull();
      vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING","1");
    }
    await turn(tap,digest(cfg,"inbound","confirmed"));
    const p = decode(family,{sealed,revision}).plan;
    if (school) expect(p.lessons).toEqual([{ member, from:day,start:"08:00",end:"13:15",subjects:["Sport"],pack:["Bag"] }]);
    else if (action === "portions") expect(p.days).toContainEqual(expect.objectContaining({day,people:6}));
    else expect(p.briefings).toEqual([actor]);
    expect((await turn(tap))?.text).toContain("nicht mehr aktuell");
  } finally {schedule.mockRestore();}
});

it("opens the selected saved recipe from either the cookbook control or a multilingual lookup",async () => {
  vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING","0");
  const {cookbook} = await import("@/lib/week/catalog");
  const recipe = cookbook(emptyPlan())[1];
  expect((await turn(text("Rezept 2")))?.text).toContain(recipe.title);
  const read = await familyPlannerReply(db,cfg,job,auth,text("Montre-moi la recette 2"),false,
    {kind:"weekPlan",input:{operation:{action:"recipe",selection:"2"}}});
  expect(read?.text).toContain(recipe.title);
  expect(read?.refs?.week?.recipe).toBe(recipe.id);
  expect(sealed).toBeNull();
});

it("offers authenticated checkouts for every displayed item, without asking for typed numbers", async () => {
  const tap = await list(1);
  const choice = digest(cfg,"inbound","choice");
  const pick = await turn(tap,choice);
  expect(pick?.text).not.toContain("Nummern");
  expect(pick?.refs?.week?.choices).toContain("buy 1");
  const old = sealed;
  prior = {source:choice, sealed:storeContext(cfg,job.binding,choice,auth,pick!.refs!)};
  await turn(text("2"));
  expect(sealed).toBe(old);
  await turn({...tap,button:pick!.buttons![1].id},digest(cfg,"inbound","checkout"));
  expect(decode(family,{sealed,revision}).plan.manual).toHaveLength(1);
});

it("replays only independent additions on the winning plan and rebuilds undo from it", async () => {
  const operation = "wa:" + job.event_key;
  const peer = randomUUID();
  const original = rpc.getMockImplementation()!;
  const winner = emptyPlan();
  let collisions = 0;
  rpc.mockImplementation(async (name, args) => {
    if (name === "family_week") {
      if (args.p_sealed || (collisions && collisions < 2)) expect(args.p_operation).toBe(operation);
      if (args.p_sealed && collisions < 2) {
        const name = ["Linsen", "Reis"][collisions++];
        winner.manual.push({ id: randomUUID(), by: peer, name, amount: 1, unit: "Stück" });
        revision = randomUUID();
        sealed = encode(family, winner);
        return { data: { conflict: true } };
      }
    }
    return original(name, args);
  });
  const reply = await approved(["Essig"]);
  const plan = decode(family, { sealed, revision }).plan;
  expect(plan.manual.map(i => i.name)).toEqual(["Linsen", "Reis", "Essig"]);
  expect(plan.changes).toHaveLength(1);
  expect(JSON.parse(reply!.refs!.week!.undo!).manual).toEqual(winner.manual);
  expect(reply?.text).toContain("Linsen");
  expect(reply?.text).toContain("Essig");
  revision = randomUUID();
  const queued = { ...reply!, to: cfg.number };
  expect(await currentWeek(db, job, auth, queued)).toBe(true);
  expect(queued.text).toContain("ergänzt");
  expect(queued.text).not.toContain("Linsen");
  expect(queued.buttons).toBeUndefined();
  expect(queued.refs).toBeUndefined();
  expect(await currentWeek(db, { ...job, event_key: "other" }, auth, queued)).toBe(false);
});

it.each(["duplicate", "overlap", "revoked"])("fails closed on %s after a cart conflict", async mode => {
  const original = rpc.getMockImplementation()!;
  let writes = 0;
  rpc.mockImplementation(async (name, args) => {
    if (name === "family_week" && args.p_sealed) {
      writes++;
      const winner = emptyPlan();
      winner.manual.push({ id: randomUUID(), name: "Kakao", amount: 1, unit: "g" });
      revision = randomUUID();
      sealed = encode(family, winner);
      return { data: { conflict: true } };
    }
    if (name === "family_week" && writes) return { data: mode === "revoked" ? null :
      { revision, sealed, legacy: null, duplicate: mode === "duplicate" } };
    return original(name, args);
  });
  const reply = await approved(["Kakao", "Mais"]);
  expect(writes).toBe(1);
  expect(reply?.text).toContain(mode === "revoked" ? "Kein Zugriff" : mode === "duplicate" ? "schon gespeichert" : "nichts ergänzt");
  expect(decode(family, { sealed, revision }).plan.manual).toHaveLength(1);
});

it("allows a signed add after a disjoint addition but never after a change to the same product", async () => {
  vi.stubEnv("ORDILO_TRANSLATE_CARDS", "0");
  vi.stubEnv("ORDILO_AGENT_FAMILY_READ_BINDING", "0");
  const reply = await familyPlannerReply(db, cfg, job, auth, text("Add a lemon"), false,
    { kind: "groceries", language: "en", input: { action: "add", items: [{name:"lemon", amount:1, unit:"Stück"}] } });
  prior = { source: job.event_key, sealed: storeContext(cfg, job.binding, job.event_key, auth, reply!.refs!) };
  const button = { ...text(""), context:"sent", command:"button" as const, button:reply!.buttons![0].id };
  await approved(["Birnen"], digest(cfg, "inbound", "peer"));
  await turn(button, digest(cfg, "inbound", "first"));
  const after = sealed;
  expect(decode(family, { sealed, revision }).plan.manual.map(i => i.name)).toEqual(["Birnen", "lemon"]);
  expect((await turn(button, digest(cfg, "inbound", "again")))?.text).toContain("nicht mehr aktuell");
  expect(sealed).toBe(after);
});
