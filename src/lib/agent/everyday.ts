import { namesOtherPerson } from "./family-names";
import { omittedHop } from "./family-path";
import { z } from "zod";
import { key, type FamilyGraph } from "./family-graph";
import { authorizedMember, eligible } from "./learning";
import { givenName, activeDetails, editDetail, noteKey } from "./personal-details";
import type { Memory } from "./memory";

const categories={preference:"Vorlieben",hobby:"Hobbys",routine:"Routinen",friend:"Freundschaften"};
export const everydayKind=z.enum(["preference","hobby","routine","friend"]);
export const everydayGrant=z.strictObject({
  memberId:z.uuid(),relationship:z.enum(["child","self"]),since:z.iso.datetime(),last:z.iso.datetime().optional(),field:everydayKind,
});
type Grant=z.infer<typeof everydayGrant>;
export function everydayCommand(text:string) {
  const match=/^([\p{L}]+) (erlauben|löschen) für ([\p{L}\p{M} -]+)$/iu.exec(key(text));
  if (!match) return;
  const field=everydayKind.options.find(k=>key(categories[k])===match[1]);
  if (field) return {kind:"everydayPermission",field,name:key(match[3]),allow:match[2]==="erlauben"} as const;
}

export function everydayStatus(memory:Memory,graph:FamilyGraph) {
  const active=(memory.everyday??[]).map(g=>{
    const member=authorizedMember(graph,g);
    return member?categories[g.field]+" für "+member.name:"Veraltete Freigabe. Bitte neu einrichten.";
  });
  return [...active,"Du kannst auch Vorlieben, Hobbys, Routinen oder Freundschaften einzeln erlauben. Dann prüfe ich deine Nachrichten hier per KI. Ich nutze die Angaben bis zu 180 Tage nur in diesem Chat. Bei Freunden merke ich mir nur den Vornamen.",
    "Schreib zum Beispiel „Hobbys erlauben für“ oder „Hobbys löschen für“ mit dem Namen. „Was hast du dir gemerkt?“ zeigt dir die Angaben."].join("\n");
}

export function controlEveryday(memory:Memory,command:NonNullable<ReturnType<typeof everydayCommand>>,now:Date,graph?:FamilyGraph) {
  const member=graph?.members.find(m=>key(m.name)===command.name);
  if (!graph || !member || graph.members.filter(m=>key(m.name)===command.name).length!==1)
    return {text:"Wen meinst du genau? Mit „Lernen aus“ kannst du alle Freigaben löschen."};
  const matches=(g:Grant)=>g.memberId===member.id && g.field===command.field;
  const grants=memory.everyday??[];
  const other=grants.filter(g=>!matches(g));
  const details=memory.details?.filter(d=>!d.source || d.member!==member.id || d.kind!==command.field);
  const next={...memory,details,everyday:other};
  if (!command.allow) return {text:"Die Freigabe und die dazu gelernten Angaben sind gelöscht.",next};
  if (!eligible(graph,member.id)) return {text:"Das geht nur für dich oder ein direkt zugeordnetes Kind ohne eigenes Konto."};
  if (grants.some(g=>matches(g)&&authorizedMember(graph,g))) return {text:"Das hast du schon erlaubt."};
  if (other.length>=20) return {text:"Bitte entferne zuerst eine Freigabe."};
  other.push({memberId:member.id,relationship:member.linked_user_id===graph.actor?"self":"child",
    field:command.field,since:now.toISOString()});
  return {text:"Ab jetzt darf ich mir "+categories[command.field]+" für "+member.name+" hier merken. Mit „Lernen aus“ löschst du das Gelernte.",next};
}

export const candidate=z.strictObject({
  intent:z.enum(["assertion","correction","withdraw","ignore"]),field:everydayKind,
  speaker:z.boolean().optional(),person:z.string(),value:z.string(),previous:z.string().nullable(),
});

// A speaker is an authenticated link, never a guess based on a remembered name.
export function speakerProfile(graph: FamilyGraph, text: string) {
  const matches = graph.members.filter(m => m.linked_user_id === graph.actor);
  if (matches.length !== 1 || omittedHop(text, 0) || namesOtherPerson(text, graph.members.map(m => m.name))) return;
  return matches[0];
}

export function everydaySubject(graph: FamilyGraph, text: string, turn: {gap:boolean;target:string;planOnly?:boolean}) {
  if (turn.planOnly) return;
  // A declined school interpretation may be a new first-person topic, never a fact about the child.
  return turn.gap ? speakerProfile(graph, text)?.id : turn.target;
}

export function applyEveryday(memory:Memory,graph:FamilyGraph,target:string,text:string,raw:unknown,
  observed:Date,source:"text"|"confirmed_transcript",now:Date) {
  const parsed=candidate.safeParse(raw);
  if (!parsed.success || parsed.data.intent==="ignore" || observed>now) return;
  const {intent,field,value,speaker}=parsed.data;
  const self = speaker ? speakerProfile(graph, text) : undefined;
  const person = speaker ? self?.name : parsed.data.person;
  if (speaker && (parsed.data.person || self?.id !== target)) return;
  const grant=memory.everyday?.find(g=>g.memberId===target && g.field===field);
  const member=grant && authorizedMember(graph,grant);
  if (!member || !grant || (grant.last && observed.getTime()<=Date.parse(grant.last)) || observed.getTime()<Date.parse(grant.since) || !person || key(person)!==key(member.name)) return;
  const literal=(v:string)=>new RegExp("(?<![\\p{L}\\p{M}\\p{N}-])"+v.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"(?![\\p{L}\\p{M}\\p{N}-])","u").test(text);
  if ((!speaker && !literal(person)) || !literal(value) || !value.trim() || value!==value.trim() ||
      key(person)===key(value) || !/^[\p{L}\p{M}\p{N} :.’'-]{1,80}$/u.test(value) ||
      (field==="friend" && !givenName(value))) return;
  const everyday=memory.everyday?.map(g=>g===grant?{...g,last:observed.toISOString()}:g);
  const items=activeDetails(memory.details??[],now);
  const same=items.filter(d=>d.member===target && d.kind===field);
  if (same.some(d=>d.source && Date.parse(d.observed)>=observed.getTime())) return;
  let previous = parsed.data.previous;
  if (intent === "correction") {
    if (previous !== null) {
      if (!previous.trim() || !literal(previous)) return;
    } else {
      // Only a single learned candidate can be replaced without naming the previous value.
      if (same.length !== 1 || !same[0].source) return;
      previous = same[0].value;
    }
    if (!same.some(item => item.source && noteKey(item.value) === noteKey(previous!))) return;
  }
  const rest=items.filter(d=>!same.includes(d)||!previous||noteKey(d.value)!==noteKey(previous));
  if (intent==="withdraw") {
    const details=items.filter(d=>!d.source || !same.includes(d)||noteKey(d.value)!==noteKey(value));
    return {...memory,everyday,details};
  }
  if (same.some(d=>!d.source)) return;
  const result=editDetail(intent==="correction"?rest:items,{field,kind:"detail",name:key(person),value,remove:false},observed,graph,true);
  if (!result.updated) return;
  result.updated[result.updated.length-1].source=source;
  return {...memory,everyday,details:result.updated};
}
