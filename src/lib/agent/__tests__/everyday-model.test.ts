// @vitest-environment node
import {expect, it, vi} from "vitest";

vi.mock("@/lib/analytics/api-usage",()=>({
  withUsageScope: (_scope:unknown,run:()=>unknown)=>run(),
  meteredOpenAIFetch:(url:string,init:RequestInit)=>{
    const payload=JSON.parse(String(init.body));
    if (String(url)!=="https://api.openai.com/v1/responses" || payload.store!==false || payload.tools)
      throw Error("Unexpected request");
    return fetch(url,{...init,redirect:"error"});
  },
}));
import {observeEveryday} from "../observe-everyday";
it.runIf(process.env.ORDILO_RECALL_MODEL==="1")("checks multilingual everyday facts and abstentions",async()=>{
  for (const [text,kind] of [
    ["In ihrer Freizeit spielt Mira leidenschaftlich gern Geige.","hobby"],
    ["Kai's favorite color is green.","preference"],
    ["Lucía tiene natación todos los lunes a las cinco.","routine"],
    ["Nina è amica di Sara.","friend"],
    ["Vielleicht mag Tom ja Schach.","ignore"],["Does Kim like climbing?","ignore"],
    ["Recuerda que Lola toca el piano.","ignore"],["Nico soffre di asma.","ignore"],
  ]) {
    const raw=await observeEveryday("synthetic",text);
    expect.soft(raw.intent==="ignore"?"ignore":raw.field).toBe(kind);
  }
},120000);

it.runIf(process.env.ORDILO_RECALL_MODEL==="1")("distinguishes the speaker from unnamed third parties",async()=>{
  for (const text of ["In meiner Freizeit lerne ich Jonglieren.", "I play badminton as a hobby.",
    "Practico escalada en mi tiempo libre.", "Nel tempo libero faccio origami."]) {
    expect(await observeEveryday("synthetic",text)).toMatchObject({speaker:true,person:"",field:"hobby",intent:"assertion"});
  }
  for (const text of ["She plays chess.", "Mi hija practica escalada.", "Er sagt, er lernt Jonglieren."])
    expect((await observeEveryday("synthetic",text)).intent).toBe("ignore");
},90000);

it.runIf(process.env.ORDILO_RECALL_MODEL==="1")("separates ongoing practice from tentative or one-off activities",async()=>{
  for (const [text,value] of [
    ["Ich spiel seit Kurzem Ukulele. Gestern zum ersten Mal ein Lied ohne Pause geschafft 🥳","Ukulele"],
    ["I've taken up pottery. Today I finally finished a bowl!","pottery"],
    ["Vielleicht probiere ich im Urlaub mal Tischtennis aus.",null],
    ["I tried a guitar once yesterday.",null],
  ] as const){
    const result=await observeEveryday("synthetic",text);
    if(value) expect.soft(result).toMatchObject({intent:"assertion",field:"hobby",speaker:true,value});
    else expect.soft(result.intent).toBe("ignore");
  }
},90000);
