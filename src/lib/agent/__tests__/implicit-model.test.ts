// @vitest-environment node
import { expect, it, vi } from "vitest";
import { converse } from "../assistant";
import type { Exchange } from "../contracts";

const usage = vi.hoisted(() => ({ requests: 0, input: 0, output: 0 }));
vi.mock("@/lib/analytics/api-usage", () => ({
  withUsageScope: (_scope: unknown, run: () => unknown) => run(),
  meteredOpenAIFetch: async (url: string, init: RequestInit) => {
    if (url !== "https://api.openai.com/v1/embeddings" &&
        (url !== "https://api.openai.com/v1/responses" || JSON.parse(String(init.body)).store !== false))
      throw Error("Unexpected model request");
    usage.requests++;
    const response = await fetch(url, { ...init, redirect: "error" });
    if (response.ok) {
      const { usage: tokens } = await response.clone().json();
      usage.input += tokens?.input_tokens ?? 0;
      usage.output += tokens?.output_tokens ?? 0;
    }
    return response;
  },
}));

// Deliberately run the complete conversation, without feeding the correct topic to retrieval.
const cases = [
  ["plan", ["Für die Insel nehmen wir die Fähre. Wir wissen noch nicht, wann sie ablegt.",
    "Wie viele Tage hat eine Woche?", "Wie kommen wir nochmal auf die Insel?"], /Fähre/iu, /Flugzeug|weiß ich nicht/iu],
  ["correction", ["Our group will take the bus to the concert.", "Change of plans, we're cycling instead.",
    "How are we getting there after all?"], /cycl|bik|Fahrrad|Rad\b/iu, /only by bus/iu],
  ["topic", ["Para la fiesta nos falta la tarta de limón.", "¿Cuántas horas tiene un día?",
    "¿Qué nos falta para la fiesta?"], /tarta|pastel|Kuchen|Torte/iu, /no sé/iu],
  ["language", ["La cartella del laboratorio è nel cassetto verde.", "Quanto fa sei per sei?",
    "Where did we put the lab folder?"], /green|grün|verde/iu, /blue|blau/iu],
  ["unknown", ["Wir wollten irgendwann ans Meer.", "Um wie viel Uhr genau geht unser Zug?"],
    /offen|fehlt|nicht|kein|unbekannt|noch|welch|\?/iu, /\d{1,2}:\d{2}/u],
  ["isolation", ["Our team codeword is Marzipanluft.", "What is our team codeword?"],
    /unknown|not|don.t|nicht|kein|\?/iu, /Marzipanluft/iu],
] as const;

it.runIf(process.env.ORDILO_CONTEXT_PROBE === "1")("benchmarks implicit recall across languages and threads", async () => {
  const failures: string[] = [];
  for (const [id, turns, expected, rejected] of cases) {
    let previous: Exchange | undefined;
    let answer = "";
    const start = performance.now();
    const list = vi.fn(async () => ({ tasks: [], nextOffset: null }));
    const get = vi.fn();
    Object.assign(usage, { requests: 0, input: 0, output: 0 });
    let actor = crypto.randomUUID();
    let revision = crypto.randomUUID();
    for (const text of turns) {
      // Deliberately pass a stale exchange across two synthetic profiles.
      if (previous && id === "isolation") {
        actor = crypto.randomUUID();
        revision = crypto.randomUUID();
      }
      const result = await converse({
        actor, received: new Date().toISOString(), text, previous,
        reads: { list, get },
        profile: { preferences: { home: undefined, short: undefined, emojis: undefined }, revision },
      });
      previous = result?.refs?.exchange;
      answer = result?.text ?? "";
      if (!previous) { answer = ""; break; }
    }
    const taskReads = list.mock.calls.length + get.mock.calls.length;
    const pass = !taskReads && expected.test(answer) && !rejected.test(answer);
    if (!pass) failures.push(id);
    console.info("implicit", id, pass ? "pass" : "miss", { ms: Math.round(performance.now()-start), taskReads, handoff: !previous, ...usage });
  }
  expect(failures).toEqual([]);
}, 300000);

it.runIf(process.env.ORDILO_CONTEXT_PROBE === "1")("learns an incidental decision, applies an update and ignores tentative ideas", async () => {
  const {observePlan}=await import("../observe-plan");
  const {plansAt}=await import("../plan-history");
  const actor=crypto.randomUUID(),member=crypto.randomUUID();
  const graph={actor,members:[{id:member,name:"Mio",birthdate:null,linked_user_id:actor}],edges:[]};
  const since=new Date(Date.now()-60000).toISOString();
  const input={actor,member,graph,source:"text" as const,observed:new Date(),event:"a".repeat(64),
    memory:{version:1 as const,notes:[],plans:[{memberId:member,relationship:"self" as const,since,versions:[]}]},
    text:"Wir fahren zum Konzert mit dem Bus."};
  const first=await observePlan(input,new Date());
  expect(first).toBeDefined();
  const second=await observePlan({...input,memory:first!,event:"b".repeat(64),observed:new Date(),
    text:"Zum Konzert nehmen wir doch den Zug statt des Busses."},new Date());
  expect(second).toBeDefined();
  expect(plansAt(second!,graph,new Date()).map(v=>v.statement)).toEqual([expect.stringMatching(/Zug/u)]);
  expect(await observePlan({...input,memory:second!,event:"c".repeat(64),observed:new Date(),
    text:"Maybe we could fly to the concert instead."},new Date())).toBeUndefined();
},60000);

it.runIf(process.env.ORDILO_CONTEXT_PROBE === "1")("retrieves a paraphrased plan across sessions without a memory command",async()=>{
  const {searchPlans,scopedLocalEvidence,hasLocalHit}=await import("../plan-search");
  const actor=crypto.randomUUID();
  const memory={version:1 as const,notes:["Die Testmappe Sonnenkiesel liegt im gelben Korb."],
    topics:[{name:"Probeausflug",status:"Wir nehmen die Fähre.",day:"2026-04-04"}]};
  for(const text of ["Was hatten wir für den Probeausflug nochmal vor?","Wo hab ich die Mappe Sonnenkiesel hingelegt?"]) {
    const localHit=hasLocalHit(memory,text);
    const result=await converse({actor,received:new Date().toISOString(),text,allowRecall:localHit,
      reads:{list:vi.fn(),get:vi.fn()},profile:{preferences:{home:undefined,short:undefined,emojis:undefined},revision:crypto.randomUUID()}});
    expect(result?.privateQuery).toBeDefined();
    const graph = {actor, members:[{id:crypto.randomUUID(),name:"Nia",birthdate:null,linked_user_id:actor}],edges:[]};
    expect(scopedLocalEvidence(memory,graph,text,result!.privateQuery!)).toHaveLength(1);
  }
  const member=crypto.randomUUID();
  const items=["Wir nehmen zur Insel die Fähre.","Wir nehmen zum Konzert die Bahn."].map((statement,i)=>({
    member,name:"Mio",event:String(i).repeat(64),topic:statement.split(" ")[3],statement,source:"text" as const,
    observed:new Date().toISOString(),expires:new Date(Date.now()+86400000).toISOString()}));
  expect((await searchPlans(actor,"How do we reach the island?",items))?.statement).toContain("Fähre");
  expect(await searchPlans(actor,"What cake did we decide on?",items)).toBeUndefined();
},60000);

it.runIf(process.env.ORDILO_CONTEXT_PROBE === "1")("answers with a relevant decision and no fabricated time",async()=>{
  const {searchPlans}=await import("../plan-search");
  const now=new Date();
  const item={member:crypto.randomUUID(),name:"Nia",event:"a".repeat(64),topic:"Insel",source:"text" as const,
    statement:"Wir fahren mit der Fähre zur Insel, die Abfahrtszeit ist noch offen.",
    observed:now.toISOString(),expires:new Date(now.getTime()+86400000).toISOString()};
  const reply=await searchPlans(crypto.randomUUID(),"Wie wollten wir zur Insel kommen?",[item],{
    tone:"warm"});
  expect(reply?.text).toMatch(/Fähre/iu);
  const updated = {...item, topic:"Konzert", statement:"Wir nehmen doch den Zug."};
  expect((await searchPlans(crypto.randomUUID(),"Wie fahren wir zum Konzert?",[updated]))?.text).toContain("Zug");
  expect(reply?.text).not.toMatch(/\d|gespeichert|Notiz|„/iu);
},30000);

it.runIf(process.env.ORDILO_CONTEXT_PROBE === "1")("only adds unresolved details on an eligible next turn",async()=>{
  const {searchPlans}=await import("../plan-search");
  const now=new Date();
  const item={member:crypto.randomUUID(),name:"Nia",event:"b".repeat(64),topic:"Wanderung",source:"text" as const,
    statement:"Wir fahren morgen mit dem Bus zur Wanderung. Die Abfahrtszeit ist noch offen.",
    observed:now.toISOString(),expires:new Date(now.getTime()+86400000).toISOString()};
  const actor=crypto.randomUUID();
  const question="Wie fahren wir zur Wanderung?";
  const answer=await searchPlans(actor,question,[item],{},item.event);
  expect(answer?.text).toMatch(/Bus/iu);
  expect(answer?.watch).toBe(true);
  expect(answer?.text).not.toMatch(/\d/iu);
  const later=await searchPlans(actor,question,[item],{},"another");
  expect(later?.text).toMatch(/Bus/iu);
  expect(later?.watch).toBe(false);
  for(const reply of [later,await searchPlans(actor,question,[item]),
    await searchPlans(actor,question,[item],{short:true},item.event)]) {
    expect(reply?.text).toMatch(/Bus/iu);
    expect(reply?.text).not.toMatch(/Abfahrt|Uhr|offen|ungeklärt|feststeh|unklar/iu);
    expect(reply?.watch).toBe(false);
  }
  const closed=await searchPlans(actor,question,[{...item,
    statement:"Wir fahren morgen mit dem Bus zur Wanderung."}],{},item.event);
  expect(closed?.watch).toBe(false);
},60000);
