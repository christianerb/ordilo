// @vitest-environment node
import { expect, it, vi } from "vitest";
import { converse } from "../assistant";
import type { Exchange } from "../contracts";

const usage = vi.hoisted(() => ({ requests: 0, input: 0, output: 0 }));
vi.mock("@/lib/analytics/api-usage", () => ({
  withUsageScope: (_scope: unknown, run: () => unknown) => run(),
  meteredOpenAIFetch: async (url: string, init: RequestInit) => {
    if (url !== "https://api.openai.com/v1/responses" || JSON.parse(String(init.body)).store !== false)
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
