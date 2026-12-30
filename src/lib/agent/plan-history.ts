import { z } from "zod";
import { key, type FamilyGraph } from "./family-graph";
import { authorizedMember, eligible } from "./learning";
import { masked } from "./conversation";
import type { Memory } from "./memory";

const version = z.strictObject({
  event: z.string().regex(/^[a-f0-9]{64}$/),
  topic: z.string().min(1).max(48),
  statement: z.string().min(1).max(180),
  source: z.enum(["text","confirmed_transcript"]),
  observed: z.iso.datetime(), expires: z.iso.datetime(),
  ended: z.iso.datetime().optional(),
  cancelled: z.literal(true).optional(),
  sharedBy: z.string().min(1).max(40).optional(),
});
export const planGrant = z.strictObject({
  memberId: z.uuid(), relationship: z.enum(["self","child"]), since: z.iso.datetime(),
  last: z.iso.datetime().optional(), versions: z.array(version).max(8),
});
type Grant = z.infer<typeof planGrant>;
type Version = z.infer<typeof version>;
const lifetime = 30 * 86400000;

export function planCommand(input: string) {
  const match = /^pläne (erlauben|löschen) für ([\p{L}\p{M} -]+)$/u.exec(key(input));
  if (match) return {kind:"planPermission",name:match[2],allow:match[1]==="erlauben"} as const;
}

export function isPlanAllowed(memory: Memory, graph: FamilyGraph, memberId: string, at?: Date) {
  if (memory.learningOff || memory.disabledPlans?.includes(memberId)) return false;
  const grant = memory.plans?.find(g => g.memberId === memberId);
  if (grant) {
    if (!authorizedMember(graph, grant)) return false;
    return !at || at.getTime() >= Date.parse(grant.since);
  }
  return Boolean(eligible(graph, memberId));
}

export function controlPlans(memory: Memory, command: NonNullable<ReturnType<typeof planCommand>>,
  now: Date, graph?: FamilyGraph) {
  const matches = graph?.members.filter(m => key(m.name) === command.name);
  if (!graph || matches?.length !== 1) return {text:"Wen genau meinst du?"};
  const person = matches[0];
  const grants = memory.plans ?? [];
  const rest = grants.filter(g => g.memberId !== person.id);
  const disabled = (memory.disabledPlans ?? []).filter(id => id !== person.id);
  if (!command.allow) return {text:"Die Freigabe und alle dazu gelernten Pläne sind gelöscht.",
    next:{...memory,plans:rest,disabledPlans:[...disabled,person.id].slice(-16)}};
  if (!eligible(graph,person.id)) return {text:"Das geht nur für dich oder ein direkt zugeordnetes Kind ohne eigenes Konto."};
  if (grants.some(g=>g.memberId===person.id && authorizedMember(graph,g)) && !memory.learningOff && disabled.length===(memory.disabledPlans ?? []).length)
    return {text:"Das hast du schon erlaubt."};
  if (rest.length >= 8) return {text:"Bitte entferne zuerst eine Freigabe."};
  const grant: Grant = {memberId:person.id,relationship:person.linked_user_id===graph.actor?"self":"child",
    since:now.toISOString(),versions:[]};
  return {text:"Ich darf mir Pläne für "+person.name+" im Familiengedächtnis bis zu 30 Tage merken und per KI wiederfinden. Mit „Pläne löschen für "+person.name+"“ entfernst du sie.",
    next:{...memory,learningOff:undefined,disabledPlans:disabled.length?disabled:undefined,plans:[...rest,grant]}};
}

// Records live inside the existing authenticated ciphertext, never in the family document index.
export function plansAt(memory: Memory, graph: FamilyGraph, now: Date, at = now) {
  return decisionsAt(memory, graph, now, at).filter(v => !v.cancelled);
}

// Cancellations are answers to direct questions, never trips for a briefing.
export function decisionsAt(memory: Memory, graph: FamilyGraph, now: Date, at = now) {
  if (at > now || memory.learningOff) return [];
  return (memory.plans ?? []).flatMap(g => {
    const member = authorizedMember(graph,g);
    if (!member || memory.disabledPlans?.includes(member.id)) return [];
    return g.versions.filter(v => Date.parse(g.since)<=Date.parse(v.observed) &&
      Date.parse(v.observed)<=at.getTime() && now.getTime()<Date.parse(v.expires) &&
      (!v.ended || at.getTime()<Date.parse(v.ended))).map(v=>({...v,member:member.id,name:member.name}));
  });
}

export function revisePlan(memory:Memory,graph:FamilyGraph,member:string,now:Date,
  input:Pick<Version,"source"|"event"|"statement"|"topic"|"observed"> & { replaces?:string; cancel?:boolean }) {
  const time=Date.parse(input.observed);
  if (!Number.isFinite(time) || !isPlanAllowed(memory,graph,member,new Date(time))) return;
  const existingGrants=memory.plans??[];
  let grant=existingGrants.find(g=>g.memberId===member);
  let grantsList=existingGrants;
  if (!grant) {
    const auto=eligible(graph,member);
    if (!auto || existingGrants.length>=8) return;
    grant={memberId:auto.id,relationship:auto.linked_user_id===graph.actor?"self":"child",
      since:new Date(0).toISOString(),versions:[]};
    grantsList=[...existingGrants,grant];
  }
  if (!authorizedMember(graph,grant) || time>now.getTime() ||
      time+lifetime<=now.getTime() || time<Date.parse(grant.since) || (grant.last && time<Date.parse(grant.last)) ||
      grant.versions.some(v=>v.event===input.event)) return;
  const versions=grant.versions.filter(v=>Date.parse(v.expires)>now.getTime());
  const old=versions.find(v=>!v.ended && !v.cancelled && v.event===input.replaces);
  if ((input.cancel || input.replaces) && !old) return;
  const {observed,statement,source,event} = input;
  const topic = old?.topic ?? input.topic;
  if (!statement.trim() || !topic.trim() || masked(statement)!==statement || masked(topic)!==topic) return;
  const current = versions.find(v => !v.ended && key(v.topic) === key(topic));
  if (current && current !== old && !current.cancelled) return;
  const next = versions.map(v => v === current ? {...v, ended: observed} : v);
  next.push(version.parse({
    observed, statement, source, event, topic, expires: new Date(time + lifetime).toISOString(),
    ...(input.cancel ? { cancelled: true } : {}),
  }));
  while (next.length>8) {
    const retired=next.findIndex(v=>v.ended);
    const discard = retired >= 0 ? retired : next.findIndex(v => v.cancelled);
    next.splice(Math.max(0, discard), 1);
  }
  return {...memory,plans:grantsList.map(g=>g===grant?{...g,last:input.observed,versions:next}:g)};
}
