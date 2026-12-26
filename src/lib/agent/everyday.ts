import { namesOtherPerson, mentionsProfile } from "./family-names";
import { omittedHop } from "./family-path";
import { z } from "zod";
import { key, type FamilyGraph } from "./family-graph";
import { authorizedMember, eligible } from "./learning";
import { givenName, literalCategory, preferenceCategory, activeDetails, editDetail, noteKey } from "./personal-details";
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

export function isEverydayAllowed(memory:Memory,graph:FamilyGraph,memberId:string,field:z.infer<typeof everydayKind>) {
  if (memory.learningOff) return false;
  if (memory.disabledEveryday?.some(d=>d.memberId===memberId && d.field===field)) return false;
  const grant=memory.everyday?.find(g=>g.memberId===memberId && g.field===field);
  return grant ? Boolean(authorizedMember(graph,grant)) : Boolean(eligible(graph,memberId));
}

export function everydayStatus(memory:Memory,graph:FamilyGraph) {
  const active=(memory.everyday??[]).map(g=>{
    const member=authorizedMember(graph,g);
    return member?categories[g.field]+" für "+member.name:"Veraltete Freigabe. Bitte neu einrichten.";
  });
  return [...active,memory.learningOff
    ? "Automatisches Lernen ist aus. Mit „Lernen an“ oder zum Beispiel „Hobbys erlauben für“ mit dem Namen schaltest du es wieder ein."
    : "Vorlieben, Hobbys, Routinen und Freundschaften merke ich mir automatisch für dich und deine Kinder (bis zu 180 Tage im Familiengedächtnis, bei Freunden nur den Vornamen).",
    "Mit „Hobbys löschen für“ (oder Vorlieben, Routinen, Freundschaften) und dem Namen stoppst du einzelne Bereiche. „Was hast du dir gemerkt?“ zeigt dir alles."].join("\n");
}

export function controlEveryday(memory:Memory,command:NonNullable<ReturnType<typeof everydayCommand>>,now:Date,graph?:FamilyGraph) {
  const member=graph?.members.find(m=>key(m.name)===command.name);
  if (!graph || !member || graph.members.filter(m=>key(m.name)===command.name).length!==1)
    return {text:"Wen meinst du genau? Mit „Lernen aus“ kannst du alle Freigaben löschen."};
  const matches=(g:Grant)=>g.memberId===member.id && g.field===command.field;
  const grants=memory.everyday??[];
  const other=grants.filter(g=>!matches(g));
  const details=memory.details?.filter(d=>!d.source || d.member!==member.id || d.kind!==command.field);
  const disabled=(memory.disabledEveryday??[]).filter(d=>!(d.memberId===member.id && d.field===command.field));
  if (!command.allow) {
    const nextDisabled=[...disabled,{memberId:member.id,field:command.field}];
    return {text:"Die Freigabe und die dazu gelernten Angaben sind gelöscht.",
      next:{...memory,details,everyday:other,disabledEveryday:nextDisabled.slice(-32)}};
  }
  if (!eligible(graph,member.id)) return {text:"Das geht nur für dich oder ein direkt zugeordnetes Kind ohne eigenes Konto."};
  if (grants.some(g=>matches(g)&&authorizedMember(graph,g)) && !memory.learningOff && disabled.length===(memory.disabledEveryday??[]).length)
    return {text:"Das hast du schon erlaubt."};
  if (other.length>=20) return {text:"Bitte entferne zuerst eine Freigabe."};
  other.push({memberId:member.id,relationship:member.linked_user_id===graph.actor?"self":"child",
    field:command.field,since:now.toISOString()});
  const next={...memory,learningOff:undefined,details,everyday:other,disabledEveryday:disabled.length?disabled:undefined};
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

// Bind an unambiguous German possessive to the selected profile before extraction.
export function explicitFriend(graph:FamilyGraph,target:string,text:string) {
  const match=/^([\p{Lu}][\p{L}-]+) (?:beste Freundin|bester Freund) heißt (\p{Lu}[\p{L}-]{1,31})[.!]?$/u.exec(text.trim());
  const member=graph.members.find(m=>m.id===target);
  if (!match || !member || match[1]!==member.name+"s" ||
      graph.members.some(m=>key(m.name)===key(match[1]) || key(m.name)===key(match[2])) ||
      graph.members.filter(m=>key(m.name)===key(member.name)).length!==1) return;
  return {intent:"assertion",field:"friend",person:member.name,speaker:false,value:match[2],previous:null} as const;
}

// Bind only known color words, never arbitrary content, to a unique possessive.
export function explicitColor(graph:FamilyGraph,target:string,text:string) {
  const match=/^([\p{Lu}][\p{L}-]+) Lieblingsfarbe ist (?:jetzt )?([\p{L}]+)(?: statt ([\p{L}]+))?[.!]?$/u.exec(text.trim());
  const member=graph.members.find(m=>m.id===target);
  const color=/^(?:rot|rosa|pink|orange|gelb|grün|türkis|blau|lila|violett|weiß|schwarz|braun|grau|beige|gold|silber)$/iu;
  if (!member || !match || match[1]!==member.name+"s" || !color.test(match[2]) || (match[3] && !color.test(match[3])) ||
      graph.members.filter(m=>key(m.name)===key(member.name)).length!==1 ||
      graph.members.some(m=>match.slice(1).some(part=>part && key(m.name)===key(part)))) return;
  return {intent:match[3]?"correction":"assertion",field:"preference",person:member.name,speaker:false,
    value:match[2],previous:match[3]??null} as const;
}

// Model quotes may include the label ("Lieblingsfarbe ist Türkis") or only the value.
// Strip only an explicit favorite label, never a negation or arbitrary sentence.
function favoriteValue(value:string) {
  return value.replace(/^(?:[\p{L}-]+s )?Lieblings[\p{L}]+ ist (?:jetzt )?/iu,"");
}

export function applyEveryday(memory:Memory,graph:FamilyGraph,target:string,text:string,raw:unknown,
  observed:Date,source:"text"|"confirmed_transcript",now:Date) {
  const parsed=candidate.safeParse(raw);
  if (!parsed.success || parsed.data.intent==="ignore" || observed>now) return;
  const {intent,field,speaker}=parsed.data;
  const category=field==="preference" ? preferenceCategory(text) : undefined;
  const value=category ? favoriteValue(parsed.data.value) : parsed.data.value;
  const self = speaker ? speakerProfile(graph, text) : undefined;
  const person = speaker ? self?.name : parsed.data.person;
  if (speaker && (parsed.data.person || self?.id !== target)) return;
  if (!isEverydayAllowed(memory,graph,target,field)) return;
  const existingGrants=memory.everyday??[];
  let grant=existingGrants.find(g=>g.memberId===target && g.field===field);
  let grantsList=existingGrants;
  if (!grant) {
    const auto=eligible(graph,target);
    if (!auto || existingGrants.length>=20) return;
    grant={memberId:auto.id,relationship:auto.linked_user_id===graph.actor?"self":"child",field,since:new Date(0).toISOString()};
    grantsList=[...existingGrants,grant];
  }
  const member=authorizedMember(graph,grant);
  if (!member || (grant.last && observed.getTime()<Date.parse(grant.last)) || observed.getTime()<Date.parse(grant.since) || !person || key(person)!==key(member.name)) return;
  const literal=(v:string)=>new RegExp("(?<![\\p{L}\\p{M}\\p{N}-])"+v.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"(?![\\p{L}\\p{M}\\p{N}-])","u").test(text);
  const names = graph.members.map(m=>m.name);
  if (!speaker && (!mentionsProfile(text,person,names) || namesOtherPerson(text,names,key(person)))) return;
  if (!literal(value) || !value.trim() || value!==value.trim() ||
      key(person)===key(value) || !/^[\p{L}\p{M}\p{N} :.’'-]{1,80}$/u.test(value) ||
      (field==="friend" && !givenName(value))) return;
  if (intent!=="withdraw" && field==="preference" && /\b(?:kein\w*|nicht|never|not)\b/i.test(text) &&
      !/\b(?:kein\w*|nicht|never|not)\b/i.test(value)) return;
  const everyday=grantsList.map(g=>g===grant?{...g,last:observed.toISOString()}:g);
  const items=activeDetails(memory.details??[],now);
  const same=items.filter(d=>d.member===target && d.kind===field && (!category || !d.category || d.category===category));
  if (same.some(d=>d.source && Date.parse(d.observed)>observed.getTime())) return;
  const matchingValue=(candidate:string)=>same.filter(d=>d.source &&
    (category ? (d.category ?? literalCategory(d.value))===category &&
      noteKey(favoriteValue(d.value))===noteKey(favoriteValue(candidate)) : noteKey(d.value)===noteKey(candidate)));
  let previous = parsed.data.previous;
  if (intent === "correction") {
    if (previous !== null) {
      if (!previous.trim() || !literal(previous)) return;
      const matches=matchingValue(previous);
      if (matches.length!==1) return;
      previous=matches[0].value;
    } else {
      // Only a single learned candidate can be replaced without naming the previous value.
      const candidates=category ? same.filter(d=>(d.category ?? literalCategory(d.value))===category) : same;
      if (candidates.length !== 1 || !candidates[0].source) return;
      previous = candidates[0].value;
    }
    if (!same.some(item => item.source && noteKey(item.value) === noteKey(previous!))) return;
  }
  const replaced=intent==="correction" && previous ? matchingValue(previous) : [];
  if (intent==="correction" && replaced.length!==1) return;
  const rest=items.filter(d=>!replaced.includes(d));
  if (intent==="withdraw") {
    const withdrawn=matchingValue(value);
    if (withdrawn.length!==1) return;
    const details=items.filter(d=>d!==withdrawn[0]);
    return {...memory,everyday,details};
  }
  if (same.some(d=>!d.source)) return;
  const result=editDetail(intent==="correction"?rest:items,{field,kind:"detail",name:key(person),value,remove:false},observed,graph,true,category);
  if (!result.updated) return;
  const added=result.updated[result.updated.length-1];
  added.source=source;
  if (category) added.category=category;
  return {...memory,everyday,details:result.updated};
}
