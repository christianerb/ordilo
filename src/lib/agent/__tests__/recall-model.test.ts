// @vitest-environment node
import {expect,it,vi} from "vitest";
import {converse} from "../assistant";

vi.mock("@/lib/analytics/api-usage",()=>({
  withUsageScope: (_scope:unknown,run:()=>unknown)=>run(),
  meteredOpenAIFetch:(url:string,init:RequestInit)=>{
    const payload=JSON.parse(String(init.body));
    if (String(url)!=="https://api.openai.com/v1/responses" || payload.store!==false)
      throw Error("Unexpected request");
    return fetch(url,{...init,redirect:"error"});
  },
}));

const probes=[
  ["Woher weißt du das?","source"],["How do you know that?","source"],
  ["¿Cómo sabes eso?","source"],["Come fai a saperlo?","source"],
  ["Was mag Lou besonders gern?","preference"],["What are Lou’s favorite things?","preference"],
  ["¿Qué le gusta a Lou?","preference"],["Cosa piace a Lou?","preference"],
] as const;

it.runIf(process.env.ORDILO_RECALL_MODEL==="1")("routes private recall in four languages",async()=>{
  vi.stubEnv("ORDILO_AGENT_WEB","0");
  try {
    for(const [index,[text,expected]] of probes.entries()){
      const source=expected==="source";
      const result=await converse({actor:"synthetic",received:new Date().toISOString(),text,
        profile:{revision:null,preferences:{short:undefined,emojis:undefined,home:undefined}},
        reads:{list:async()=>({tasks:[]}),get:async()=>({})},allowFamily:true,
        allowFamilyDetails:true,allowFamilyFollowUp:source,allowFamilySource:source,canRepeatField:source});
      if (source) expect.soft(result?.memorySource,text).toBe(true);
      else {
        const detail = result?.personalDetail;
        // The reader accepts BCP 47 tags. A region can refine the reply language.
        const language = detail?.language && new Intl.Locale(detail.language).language;
        expect.soft({ ...detail, language }, text).toEqual({
          field: expected, activity: null, weekday: null, person: "Lou", relative: null,
          language: ["de", "en", "es", "it"][index % 4],
        });
      }
    }
  } finally {vi.unstubAllEnvs();}
},180000);

it.runIf(process.env.ORDILO_RECALL_MODEL==="1")("uses an authorized local interest only for an open invitation",async()=>{
  for(const [text,allowed] of [
    ["Ich habe nachher Zeit für mich. Was könnte ich machen?",true],
    ["Any ideas for a free afternoon to myself?",true],
    ["Tengo la tarde libre para mí. ¿Qué me recomiendas hacer?",true],
    ["Oggi ho un po’ di tempo per me, cosa potrei fare?",true],
    ["Ich möchte mal etwas ganz Neues ausprobieren. Hast du Ideen?",false],
    ["Was kann mein Bruder am Samstag machen?",false],
  ] as const) {
    const result=await converse({actor:"synthetic",received:new Date().toISOString(),text,
      profile:{revision:crypto.randomUUID(),preferences:{short:undefined,emojis:undefined,home:undefined}},
      reads:{list:async()=>({tasks:[]}),get:async()=>({})},allowFamily:true,
      allowFamilyDetails:true,allowPastime:true});
    expect.soft(result?.personalDetail?.suggest?.split("[activity]").length===2,text).toBe(allowed);
  }
},120000);

it.runIf(process.env.ORDILO_RECALL_MODEL==="1")("switches direction after a declined personal suggestion",async()=>{
  const result=await converse({actor:"synthetic",received:new Date().toISOString(),
    text:"Mal was anderes bitte. Keine Musik.",
    profile:{revision:crypto.randomUUID(),preferences:{short:undefined,emojis:undefined,home:undefined}},
    reads:{list:async()=>({tasks:[]}),get:async()=>({})},allowFamily:true,
    allowFamilyDetails:true,allowPastime:true,previousPastimeIdea:true});
  expect(result?.personalDetail).toBeUndefined();
  expect(result?.text).toBeTruthy();
  expect(result?.text).not.toMatch(/Ukulele|Gitarre|Piano|[Ww]orum geht/);
},30000);
