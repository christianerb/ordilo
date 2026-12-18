// @vitest-environment node
import {expect, it, vi} from "vitest";
import {gradeMemory,memoryProbes} from "@/lib/ai/evals/incidental-memory";
import {observeTurn} from "../observe-turn";
import {GENERAL_MODEL} from "@/lib/ai/models";
import {recordRun} from "@/lib/ai/evals/family-baseline";
import {fingerprint,type Sample} from "@/lib/ai/evals/benchmark";

vi.mock("@/lib/analytics/api-usage",()=>({
  withUsageScope: (_scope:unknown,run:()=>unknown)=>run(),
  meteredOpenAIFetch:(url:string,init:RequestInit)=>{
    const payload=JSON.parse(String(init.body));
    if (String(url)!=="https://api.openai.com/v1/responses" || payload.store!==false || payload.tools)
      throw Error("Unexpected request");
    return fetch(url,{...init,redirect:"error"});
  },
}));

it.runIf(process.env.ORDILO_OBSERVATION_MODEL==="1")("scores proposals separately from family reads",async()=>{
  if (!process.env.OPENAI_API_KEY) throw Error("Missing test key");
  const samples: Sample[]=[];
  const variants = [["Mira","Lindenfeldschule"],["Elio","Nordtalschule"]];
  for (const [index,[person,value]] of variants.entries()) {
    for (const probe of memoryProbes(person,value)) {
      const {text,members:names,gap}=probe.input;
      const members=names.map((name,i)=>({name,id:String(i)}));
      const subject=members.find(m=>m.name===gap);
      const start=performance.now();
      let outcome:Sample["outcome"]="error";
      try {
        const proposal=await observeTurn("synthetic",{text,members,now:1,revision:"r",
          gap:subject && {field:"education",memberId:subject.id,revision:"r",expiresAt:2}});
        const actual=proposal && {subject:members.find(m=>m.id===proposal.memberId)!.name,
          value:proposal.value,correction:proposal.correction};
        const grade=gradeMemory(probe,actual);
        outcome=grade==="pass"?"pass":grade==="missed"?"missing":"wrong-person-or-detail";
      } catch { /* No prompt, provider body or credentials in reports. */ }
      samples.push({id:index+"-"+probe.id,group:probe.expected?"Learn":"Abstain",outcome,ms:Math.round(performance.now()-start)});
      if (samples.length>=3 && samples.slice(-3).every(s=>s.outcome==="error")) throw Error("Model unavailable");
    }
  }
  recordRun({suite:"incidental-v1",model:GENERAL_MODEL,rounds:[samples],
    fingerprint:fingerprint(["src/lib/ai/evals/incidental-memory.ts"])},"incidental");
  expect(samples.filter(s=>s.outcome!=="pass").map(s=>s.id)).toEqual([]);
},600000);
