// @vitest-environment node
import { expect, it, vi } from "vitest";
import { converse } from "../assistant";
import type { Exchange } from "../contracts";

vi.mock("@/lib/analytics/api-usage", () => ({
  withUsageScope: (_scope: unknown, run: () => unknown) => run(),
  meteredOpenAIFetch: fetch,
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
] as const;

it.runIf(process.env.ORDILO_CONTEXT_PROBE === "1")("benchmarks implicit recall across languages and threads", async () => {
  const failures: string[] = [];
  for (const [id, turns, expected, rejected] of cases) {
    let previous: Exchange | undefined;
    let answer = "";
    for (const text of turns) {
      const result = await converse({
        actor: "synthetic", received: new Date().toISOString(), text, previous,
        reads: { list: async () => ({ tasks: [], nextOffset: null }), get: vi.fn() },
        profile: { preferences: { home: undefined, short: undefined, emojis: undefined }, revision: null },
      });
      previous = result?.refs?.exchange;
      answer = result?.text ?? "";
      if (!previous) { console.info("unexpected handoff",id,Object.keys(result??{})); answer = ""; break; }
    }
    const pass = expected.test(answer) && !rejected.test(answer);
    if (!pass) failures.push(id);
    console.info("implicit", id, pass ? "pass" : "miss", pass ? "" : answer.slice(0,200));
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
  const {searchPlans,localEvidence,hasLocalHit}=await import("../plan-search");
  const actor=crypto.randomUUID();
  const memory={version:1 as const,notes:["Die Testmappe Sonnenkiesel liegt im gelben Korb."],
    topics:[{name:"Probeausflug",status:"Wir nehmen die Fähre.",day:"2026-04-04"}]};
  for(const text of ["Was hatten wir für den Probeausflug nochmal vor?","Wo hab ich die Mappe Sonnenkiesel hingelegt?"]) {
    const localHit=hasLocalHit(memory,text);
    const result=await converse({actor,received:new Date().toISOString(),text,localHit,allowRecall:localHit,
      reads:{list:vi.fn(),get:vi.fn()},profile:{preferences:{home:undefined,short:undefined,emojis:undefined},revision:crypto.randomUUID()}});
    expect(result?.privateQuery).toBeDefined();
    expect(localEvidence(memory,text,result?.privateQuery?.anchor)).toHaveLength(1);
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
    initiative:true,preferences:{tone:"warm"},now});
  expect(reply?.text).toMatch(/Fähre/iu);
  expect(reply?.text).not.toMatch(/\d|gespeichert|Notiz|„/iu);
},30000);
