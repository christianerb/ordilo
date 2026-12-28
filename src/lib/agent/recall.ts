import { languageTag } from "./locale";
import { mentionsProfile } from "./family-names";
import { isEverydayAllowed, speakerProfile } from "./everyday";
import {z} from "zod";
import type {KnowledgeGap} from './family-context';
import {currentDetails,detailSchema,preferenceCategory,literalCategory} from "./personal-details";
import {key,relatives,type FamilyGraph} from "./family-graph";
import {familyIntent,roles,namesOtherPerson} from "./family-intent";
import {omittedHop} from "./family-path";
import {validContinuation,type Focus} from "./family-focus";
import {recallEducation} from "./learning";
import type {Memory} from "./memory";

export const detailRead=z.strictObject({
  field:detailSchema.shape.kind,
  language:languageTag.describe("BCP 47 reply language including script if relevant").optional(),
  person:familyIntent.shape.person,
  relative:z.enum([...familyIntent.shape.relative.unwrap().options, "self"]).nullable(),
  activity:z.string().min(1).max(64).nullable().describe("For routines only, exact activity from this question, or null"),
  weekday:z.number().int().min(1).max(7).nullable().describe("For routines only, ISO weekday explicitly requested or null"),

});
export type DetailRead=z.infer<typeof detailRead> & {suggest?:string; alternative?:string};
type Snapshot={graph:FamilyGraph;revision:string};
type Evidence=NonNullable<Focus["evidence"]>;
type Read={text:string;person:string;evidence:Evidence;day?:string;activity?:string};

// Only direct children can be addressed through a relationship in this private store.
// Localized role labels validate the planner's choice. Only graph edges grant access.
const childRoles={
  daughter:[roles.daughter,"daughter","hija","figlia"],
  son:[roles.son,roles.son+"es","son","hijo","figlio"],
  children:["kind","child"],
};
function agrees(text:string,relative:NonNullable<DetailRead["relative"]>) {
  const tokens=key(text).match(/[\p{L}\p{M}-]+/gu)??[];
  const hits=Object.entries(childRoles).flatMap(([role,labels])=>tokens.filter(t=>labels.includes(t)).map(()=>role));
  return hits.length===1 && hits[0]===relative;
}
const weekdayLabels=new Map<string,number>();
for(const locale of ["de","en","es","it"]){
  const format=new Intl.DateTimeFormat(locale,{weekday:"long",timeZone:"UTC"});
  for(let day=1;day<=7;day++){
    const label=key(format.format(new Date(Date.UTC(2024,0,day))));
    weekdayLabels.set(label,day);
    if(locale==="de" || locale==="en") weekdayLabels.set(label+"s",day);
  }
}
export function days(text:string) {
  return new Set((key(text).match(/[\p{L}\p{M}-]+/gu)??[]).flatMap(word=>weekdayLabels.get(word)??[]));
}

function includesActivity(text:string,activity:string) {
  const tokens=(value:string)=>key(value).match(/[\p{L}\p{M}\p{N}-]+/gu)??[];
  const words=tokens(text),target=tokens(activity);
  return !!target.length && words.some((_,i)=>target.every((part,j)=>words[i+j]===part));
}

function relevant(value:string,topic:Pick<Focus,"day"|"activity">) {

  const day=topic.day && weekdayLabels.get(key(topic.day));
  return (!topic.day || (!!day && days(value).has(day))) &&
    (!topic.activity || includesActivity(value,topic.activity));
}

function bounded(text: string) {
  return text.length <= 3600 ? text : "Dazu habe ich viele Angaben. Wonach suchst du genau?";
}

export function reviewRoutine(items: NonNullable<Memory["details"]>,graph: FamilyGraph,memory: Memory,now:Date) {
  const item=items[0];
  if (items.length!==1 || item.kind!=="routine" || memory.initiative===false ||
    +now-Date.parse(item.observed)<76*86400000 || !isEverydayAllowed(memory,graph,item.member,"routine")) return "";
  const member=graph.members.find(m=>m.id===item.member);
  if (!member) return "";
  return "\nGilt das noch? Dann schreib „Bestätige Routine für "+member.name+": "+item.value+"“.";
}

export function routineEvidence(gap:KnowledgeGap,graph:FamilyGraph,memory:Memory,now:Date) {
  if (gap.field!=="routine") return;
  const items=currentDetails(memory.details??[],graph,gap.person,now)
    .filter(d=>d.kind==="routine" && relevant(d.value,gap));
  if (!items.length) return;
  return {evidence:{member:items[0].member,kind:"routine" as const},
    text:bounded(items.map(item=>"„"+item.value+"“").join("\n")+reviewRoutine(items,graph,memory,now))};
}

export function readDetail(query:DetailRead,current:string,family:Snapshot,memory:Memory,revision:string|null,
  now:Date,focus?:Focus):Read|undefined {
  const {graph}=family;
  const {person,relative,field}=query;
  const names=graph.members.map(m=>key(m.name));
  let name:string;
  if (relative === "self") {
    const speaker = !person && speakerProfile(graph, current);
    if (!speaker) return;
    name = key(speaker.name);
  } else if (relative) {
    if (!agrees(current,relative) || person || omittedHop(current,1) || namesOtherPerson(current,names)) return;
    const matches=relatives(graph,roles[relative]);
    if (matches.length!==1) return;
    name=key(matches[0].name);
  } else if (person) {
    if (!mentionsProfile(current,person,names) || namesOtherPerson(current,names,key(person)) || omittedHop(current,0)) return;
    name=key(person);
  } else {
    if (!focus || !validContinuation(focus,current,family,revision,memory.notes) || omittedHop(current,0)) return;
    name=focus.person;
  }
  const topic:Pick<Focus,"day"|"activity">={};
  if (field==="routine") {
    if (!person && !relative && (focus?.field==="routine" || focus?.evidence?.kind==="routine")) {
      topic.day=focus.day;
      topic.activity=focus.activity;
    }
    const requested=days(current);
    if (requested.size>1 || (query.weekday && !requested.has(query.weekday))) return;
    if (requested.size) topic.day=[...weekdayLabels].find(([,id])=>requested.has(id))?.[0];
    if (query.activity) {
      if (!includesActivity(current,query.activity)) return;
      topic.activity=query.activity;
    }
  }
  if (query.suggest && (field!=="hobby" || relative!=="self")) return;
  if (relative==="self" && graph.members.filter(m=>key(m.name)===name).length!==1) return;
  const category=field==="preference" ? preferenceCategory(current) : undefined;
  const available=currentDetails(memory.details??[],graph,name,now).filter(d=>d.kind===field && relevant(d.value,topic));
  const items=category ? available.filter(d=>(d.category ?? literalCategory(d.value))===category) : available;
  if (field==="routine" && items.length>1 && !topic.day && !topic.activity) return;
  if (!items.length) return;
  const member=graph.members.find(m=>m.id===items[0].member)!;
  if (field === "hobby" || field === "preference") {
    const language = query.language ?? "de";
    const values=items.map(d=>d.value);
    const compact=values.join(", ");
    if (query.suggest) {
      if (member.linked_user_id!==graph.actor || relative!=="self" || field!=="hobby") return;
      const idea=items.reduce((a,b)=>a.observed>=b.observed?a:b).value;
      if (query.suggest.split("[activity]").length!==2 || /[\p{Cc}\p{Cf}]|https?:|www\./iu.test(query.suggest)) return;
      const [before, after] = query.suggest.split("[activity]");
      const adjacent = [before.trim().split(/\s+/).at(-1), after.trim().split(/\s+/)[0]];
      const repeated = adjacent.some(word => word && key(word.replace(/[.!?,]+$/, "")) === key(idea));
      const text = repeated ? idea + "?" : before + idea + after;
      return {text:memory.short || memory.tone==="direct"?idea+"?":text,person:name,evidence:{member:member.id,kind:field}};
    }
    let list: string;
    try {
      const [locale] = Intl.ListFormat.supportedLocalesOf([language]);
      list = locale ? new Intl.ListFormat(locale).format(values) : values.join("\n");
    } catch {
      list = values.join("\n");
    }
    // A private value may already be a sentence. Never prepend a predicate to free text.
    const answer=values.some(value=>/\s/u.test(value)) ? values.join("\n") :
      /\p{P}$/u.test(list) ? list : list+".";
    const continuation = !relative && !person && focus?.evidence?.member === member.id &&
      focus.evidence.kind === field && validContinuation(focus,current,family,revision,memory.notes);
    const text = memory.short || memory.tone === "direct" || continuation
      ? compact : answer;
    return {text:bounded(text), person:name, evidence:{member:member.id,kind:field}};
  }
  const values=items.map(d=>"„"+d.value+"“");
  const text=values.length===1 ? values[0] :
    "Das hast du mir zu "+member.name+" gesagt\n"+values.map(v=>"• "+v).join("\n");
  return {...topic,text:bounded(text+reviewRoutine(items,graph,memory,now)),person:name,evidence:{member:member.id,kind:field}};
}

// Only the encrypted focus contains the pointer. Re-read all evidence locally.
export function explainRecall(focus:Focus,current:string,family:Snapshot,memory:Memory,revision:string|null,now:Date) {
  const ref=focus.evidence;
  if (!ref || !validContinuation(focus,current,family,revision,memory.notes) || omittedHop(current,0)) return;
  const member=family.graph.members.find(m=>m.id===ref.member);
  if (!member || key(member.name)!==focus.person) return;
  const date=(iso:string)=>new Date(iso).toLocaleDateString("de-DE",{timeZone:"Europe/Berlin"});
  const speakerName=family.graph.members.find(m=>m.linked_user_id===family.graph.actor)?.name;
  const fromPartner=(sharedBy?:string)=>Boolean(sharedBy && (!speakerName || key(sharedBy)!==key(speakerName)));
  if (ref.kind==="school") {
    const known=recallEducation(memory.learning??[],family.graph,member.name,memory.notes,now);
    if (known?.kind!=="current" || known.memberId!==ref.member) return;
    const when=date(known.fact.observed);
    if (fromPartner(known.fact.sharedBy)) {
      return known.fact.sharedBy+" hat mir am "+when+" von "+member.name+" und der Schule erzählt.";
    }
    return known.fact.source==="text"
      ? "Du hast mir am "+when+" hier im Chat von "+member.name+" und der Schule erzählt."
      : "Das stand in deiner Sprachnachricht vom "+when+". Du hast die Abschrift hier bestätigt.";
  }
  const details=currentDetails(memory.details??[],family.graph,member.name,now).filter(d=>d.kind===ref.kind && relevant(d.value,focus));
  if (!details.length) return;
  const dates=[...new Set(details.map(d=>date(d.observed)))];
  const partnerNames=[...new Set(details.map(d=>d.sharedBy).filter(fromPartner))];
  if (partnerNames.length===1) {
    return partnerNames[0]+" hat mir das am "+dates.join(" und am ")+" für "+member.name+" erzählt.";
  }
  if (details.some(d=>d.source)) return "Das hast du mir hier am "+dates.join(" und am ")+" erzählt.";
  return "Du hast mich hier am "+dates.join(" und am ")+" gebeten, mir das für "+member.name+" zu merken.";
}
