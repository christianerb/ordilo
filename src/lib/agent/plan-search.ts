import { selection, instructions, allowHint, planReply, type Options } from "./plan-reply";
import "server-only";
import { z } from "zod";
import { chatClient } from "@/lib/ai/chat-client";
import { EMBEDDINGS_MODEL, EMBEDDING_DIMENSIONS, GENERAL_MODEL } from "@/lib/ai/models";
import { withUsageScope } from "@/lib/analytics/api-usage";
import { masked } from "./conversation";
import { key, relatives, type FamilyGraph } from "./family-graph";
import { mentionsName, namesOtherPerson } from "./family-names";
import { plansAt } from "./plan-history";
import type { Memory } from "./memory";

export const privateQuery = z.strictObject({
  subject:z.enum(["self","named","child","son","daughter","unclear"]),
  name:z.string().nullable(), history:z.boolean(),
  anchor:z.string().nullable().describe("Copy a distinctive literal subject or identifier from current, or null"),
});
export type PrivateQuery = z.infer<typeof privateQuery>;
const words=(s:string)=>key(s).match(/[\p{L}\p{M}\p{N}]+/gu)??[];
const contains=(text:string,phrase:string)=>words(phrase).length>0 &&
  (" "+words(text).join(" ")+" ").includes(" "+words(phrase).join(" ")+" ");

export function hasLocalHit(memory:Memory,text:string) {
  const tokens=new Set(words(text));
  return memory.topics?.some(t=>contains(text,t.name)) || memory.notes.some(n=>
    words(n).some(t=>tokens.has(t) && t.length>=5));
}

// Explicitly saved private text stays local, including when a model chooses the read.
export function localEvidence(memory: Memory, text: string, anchor?:string|null) {
  const topics=(memory.topics??[]).filter(t=>contains(text,t.name));
  const clues=anchor && contains(text,anchor) ? words(anchor) : [];
  // A paraphrase may split a compound. Require an exact, distinctive shared token.
  const distinctive=clues.filter(t=>t.length>=5);
  const notes=memory.notes.filter(n=>(distinctive.some(token=>contains(n,token)) &&
      distinctive.every(t=>words(n).some(w=>w.endsWith(t)))) ||
    (clues.length>1 && contains(n,clues.join(" "))));
  return [...topics.map(t=>t.status),...notes];
}

export function scopedPlans(memory:Memory, graph:FamilyGraph, text:string, query:PrivateQuery, now:Date) {
  const {name,subject}=query;
  if (subject==="unclear" || (subject==="named")!==!!name ||
    namesOtherPerson(text,graph.members.map(m=>m.name),name?key(name):undefined)) return [];
  const matches=subject==="named"?graph.members.filter(m=>name && key(name)===key(m.name) && mentionsName(text,m.name)):
    subject==="self"?graph.members.filter(m=>m.linked_user_id===graph.actor):
    relatives(graph,subject==="son"?"sohn":subject==="daughter"?"tochter":"kinder");
  if (matches.length!==1) return [];
  const member=matches[0].id;
  if (!query.history) return plansAt(memory,graph,now).filter(v=>v.member===member);
  const grant=memory.plans?.find(g=>g.memberId===member);
  return (grant?.versions??[]).filter(v=>v.ended).flatMap(v=>
    plansAt(memory,graph,now,new Date(v.observed)).filter(p=>p.member===member && p.event===v.event));
}

type Candidate = ReturnType<typeof scopedPlans>[number];
export function rankPlans(text:string, items:Candidate[], vectors:number[][]) {
  const terms=new Set(words(text));
  const [query,...rows]=vectors;
  const dot=(v:number[])=>query.reduce((sum,n,i)=>sum+n*v[i],0);
  const lexical=items.map(v=>[...new Set(words(v.topic+" "+v.statement))].filter(t=>terms.has(t)).length);
  const semantic=rows.map(dot);
  const rank=(scores:number[],index:number)=>1+scores.filter(n=>n>scores[index]).length;
  return items.map((item,i)=>({item,score:1/rank(semantic,i)+(lexical[i]?1/rank(lexical,i):0)}))
    .sort((a,b)=>b.score-a.score).slice(0,4).map(row=>row.item);
}

export async function searchPlans(actor:string, current:string, items:Candidate[],options:Options={preferences:{},initiative:false,now:new Date()}) {
  if (!items.length) return;
  const text=masked(current);
  return withUsageScope({userId:actor,operation:"chat"},async()=>{
    // Only the already authorized subject's plan spans are embedded. Do not persist semantic indexes.
    const client=chatClient(5000);
    const result=await client.embeddings.create({model:EMBEDDINGS_MODEL,dimensions:EMBEDDING_DIMENSIONS,
      input:[text,...items.map(v=>v.topic+" "+v.statement)]});
    const rows=result.data.slice().sort((a,b)=>a.index-b.index);
    if(rows.length!==items.length+1 || rows.some((r,i)=>r.index!==i || r.embedding.length!==EMBEDDING_DIMENSIONS)) return;
    const ranked=rankPlans(text,items,rows.map(r=>r.embedding));
    const selected=await client.responses.create({model:GENERAL_MODEL,store:false,reasoning:{effort:"none"},max_output_tokens:360,
      instructions:instructions(options),
      input:JSON.stringify({question:text,options:ranked.map(hit=>({
        topic:hit.topic,statement:hit.statement,observed:hit.observed,ended:hit.ended,hintAllowed:allowHint(hit,options),
      }))}),
      text:{format:{type:"json_schema",name:"select_plan",strict:true,schema:z.toJSONSchema(selection)}}});
    if (selected.status!=="completed") return;
    const choice=selection.parse(JSON.parse(selected.output_text));
    const hit=choice.index===null?undefined:ranked[choice.index];
    return hit?{...hit,...planReply(hit,choice,options)}:undefined;
  });
}
