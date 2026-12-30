import "server-only";
import {cardCopy,fillCopy} from "@/lib/agent/card-copy";
import {briefingCalendar} from "@/lib/agent/availability";
import {calendarReadEnabled} from "@/lib/agent/capabilities";
import {futureSlot,planningHint,type Slot} from "@/lib/agent/initiative";
import {taskTools} from "@/lib/agent/tasks";
import {channelTaskReads} from "@/lib/channels/tasks";
import {loadFamily} from "./family";
import {memoryStore} from "./memory";
import {watchesEnabled} from "./reminders";

type Args=Parameters<typeof memoryStore>;
type Job=Args[2]&{subject:string};
async function evaluate(client:Args[0],config:Args[1],job:Job,auth:Args[3],to:string,slot:Slot) {
  if (!auth.scopes.includes("tasks.read") || !watchesEnabled(job.binding,to) || !futureSlot(slot,new Date())) return;
  // Only reuse verified controls from the proposal. A delivery worker
  // never starts a translation or gives a model access to these reads.
  const copy=slot.language ? await cardCopy("task",slot.language) : undefined;
  if (copy && copy.locale!==slot.language) return;
  const store=memoryStore(client,config,job,auth);
  const state=await store.routines(slot.day);
  if (state.initiative === false) return;
  const channel={provider:"whatsapp" as const,binding:job.binding,digest:job.subject};
  const calendar=calendarReadEnabled(job.binding);
  const [titles,agenda,details]=await Promise.all([
    taskTools(channelTaskReads(client,channel),true).dayTitles(slot.day),
    calendar ? briefingCalendar(client,auth.family,slot.day) : undefined,
    state.revision ? store.planningRoutines(slot.day,to,state.revision) : undefined,
  ]);
  if (!titles) return;
  const hint=planningHint(slot,titles,[...state.items,...details?.items??[]],agenda?.events??[],state.preferences,new Date(),
    copy ? key=>fillCopy(copy.labels[key],{time:slot.at}) : undefined);
  if (!hint) return;
  if (details && (await loadFamily(client,config,job.binding,to,auth))?.revision!==details.revision) return;
  const check=await client.rpc("wa_memory_read",{job:job.id,claim:job.lease});
  if (check.error || (check.data?.revision ?? null) !== (state.revision ?? null) || !watchesEnabled(job.binding,to) ||
      (calendar && !calendarReadEnabled(job.binding))) return;
  return hint;
}

// A failed optional read must never prevent sending the original confirmation.
export async function proposalHint(...args:Parameters<typeof evaluate>) {
  let timer:ReturnType<typeof setTimeout>|undefined;
  try {
    return await Promise.race([evaluate(...args),new Promise<undefined>(resolve=>{
      timer=setTimeout(()=>resolve(undefined),850);
    })]);
  } catch {
    console.warn("whatsapp.hint_unavailable");
  } finally {clearTimeout(timer);}
}
