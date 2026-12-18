import {planCommand} from "@/lib/agent/plan-history";
import "server-only";
import {everydayCommand} from "@/lib/agent/everyday";
import {socialTurn} from "@/lib/agent/voice";
import { authorizedMember, eligible, learningCommand } from "@/lib/agent/learning";
import { key } from "@/lib/agent/family-graph";
import { memorySchema } from "@/lib/agent/memory";
import { digest, equals, open } from "./config";
import { readContext } from "./context";
import { loadFamily, profilesAllowed } from "./family";
import { memoryKey, memoryStore } from "./memory";
import type { Inbound, Reply } from "./messages";

type Args=Parameters<typeof memoryStore>;
type Job=Args[2];
const stale:Reply={private:true,text:"Das passt nicht mehr zum aktuellen Stand. Mit „Gedächtnis einrichten“ kannst du neu wählen."};
const setup=(msg:Inbound)=>key(msg.text)==="gedächtnis einrichten";
const enabled=(job:Job,msg:Inbound)=>process.env.ORDILO_AGENT_LEARNING_BINDING===job.binding &&
  profilesAllowed(job.binding,msg.to) && !msg.forwarded && !msg.part && !msg.afterFile && !msg.run;
const token=(config:Args[1],event:string,choice:string)=>"learn:"+choice+":"+digest(config,"welcome",event+":"+choice);

// Reply to the original request first. No profiling decision is inferred from silence.
export async function welcome(client:Args[0],config:Args[1],job:Job,auth:Args[3],msg:Inbound,response:Reply) {
  if (!enabled(job,msg) || msg.command!=="text" || !msg.messageId || msg.context || response.buttons ||
      response.permissionStatus || response.briefing || response.statusFile || response.archiveDoc || response.deferred || response.fileRef || response.fileSearch || response.reminder || response.calendarWrite ||
      response.refs?.pending || response.refs?.question || response.refs?.draftTitle || response.text.length>420 ||
      !auth.scopes.includes("tasks.read")) return;
  if (!setup(msg)) {
    if (planCommand(msg.text) || everydayCommand(msg.text) || learningCommand(msg.text) || (response.text.includes("?") && socialTurn(msg.text)!=="hello")) return;
    const earlier=await client.from("wa_introduced").select("binding").eq("binding",job.binding).limit(1);
    if (earlier.error || earlier.data?.length) return;
  }
  const {data,error}=await client.rpc("wa_memory_read",{job:job.id,claim:job.lease});
  if (error || !data || (response.conversational && (response.memoryRevision??null)!==data.revision)) return;
  const memory=data.sealed && memorySchema.parse(open(config,memoryKey(job.binding,auth),data.sealed));
  if (memory && (memory.learning || memory.plans?.length) && !setup(msg)) return;
  const family=await loadFamily(client,config,job.binding,msg.to,auth);
  if (!family || (response.familyRevision && response.familyRevision!==family.revision)) return;
  const selected=memory ? memory.learning??[] : [];
  const choices=family.graph.members.filter(m=>eligible(family.graph,m.id) && !selected.some(g=>authorizedMember(family.graph,g)?.id===m.id) &&
    (m.linked_user_id===auth.actor || (/^[\p{L}\p{M} -]+$/u.test(m.name) && m.name.length<=12)))
    .sort((a,b)=>Number(!!a.linked_user_id)-Number(!!b.linked_user_id)).slice(0,2);
  const direct="Weitere Personen kannst du einzeln mit „Schulwissen erlauben für“ und dem Namen auswählen.";
  if (!choices.length) {
    if (setup(msg)) response.text+=" "+direct;
    return;
  }
  const intro="Darf ich mir merken, wer auf welche Schule geht? Ich prüfe deine Nachrichten hier per KI und nutze die Angabe bis zu einem Jahr nur in diesem Chat. Das gilt nur für die Person, die du auswählst. Mit „Lernen aus“ löschst du das Gelernte. Du kannst auch ohne Lernen weitermachen. "+direct;
  response.text=setup(msg)?intro:(socialTurn(msg.text)==="hello"?"Hey, ich bin Ordilo.":response.text)+"\n\n"+intro;
  response.private=true;
  response.conversational=true;
  response.familyRevision=family.revision;
  response.memoryRevision=data.revision??undefined;
  response.refs={...(response.refs??{visible:[],more:false,filter:{from:null,through:null,match:null}}),
    welcome:{graph:family.revision,memory:data.revision,members:choices.map(m=>m.id)}};
  response.buttons=[...choices.map((m,i)=>({id:token(config,job.event_key,String(i)),
    title:m.linked_user_id===auth.actor?"Ja, für mich":"Ja, für "+m.name})),
    {id:token(config,job.event_key,"no"),title:"Nein, danke"}];
}

export async function decideWelcome(client:Args[0],config:Args[1],job:Job,auth:Args[3],msg:Inbound) {
  if (!enabled(job,msg) || msg.command!=="button" || !msg.button || !msg.context || !auth.scopes.includes("tasks.read")) return stale;
  const {data,error}=await client.rpc("wa_agent_context",{job:job.id,claim:job.lease,reply_to:digest(config,"sent",msg.context)});
  if (error || !data) return stale;
  const prior=readContext(config,job.binding,auth,data)?.welcome;
  const last=await client.rpc("wa_agent_context",{job:job.id,claim:job.lease});
  if (last.error || last.data?.source!==data.source) return stale;
  const choice=["0","1","no"].find(c=>equals(msg.button!,token(config,data.source,c)));
  if (!prior || !choice) return stale;
  const family=await loadFamily(client,config,job.binding,msg.to,auth);
  const member=family && eligible(family.graph,prior.members[choice==="no"?0:Number(choice)]);
  if (!member || family?.revision!==prior.graph) return stale;
  return memoryStore(client,config,job,auth).handle(choice!=="no" ?
    {kind:"educationPermission",name:key(member.name),allow:true} : {kind:"learningOff"},msg.to,undefined,"",prior);
}
