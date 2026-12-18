import {z} from "zod";
import type {KnowledgeGap} from './family-context';
import {currentDetails,detailSchema} from "./personal-details";
import {key,relatives,type FamilyGraph} from "./family-graph";
import {familyIntent,roles,mentionsName,namesOtherPerson} from "./family-intent";
import {omittedHop} from "./family-path";
import {validContinuation,type Focus} from "./family-focus";
import {recallEducation} from "./learning";
import type {Memory} from "./memory";

export const detailRead=z.strictObject({
  field:detailSchema.shape.kind,
  person:familyIntent.shape.person,
  relative:familyIntent.shape.relative,
});
export type DetailRead=z.infer<typeof detailRead>;
type Snapshot={graph:FamilyGraph;revision:string};
type Evidence=NonNullable<Focus["evidence"]>;
type Read={text:string;person:string;evidence:Evidence};

function relevant(value:string,topic:Pick<Focus,"day"|"activity">) {
  const tokens=new Set(key(value).match(/[\p{L}\p{M}-]+/gu));
  return (!topic.day || tokens.has(key(topic.day))) && (!topic.activity || tokens.has(key(topic.activity)));
}

export function routineEvidence(gap:KnowledgeGap,graph:FamilyGraph,memory:Memory,now:Date) {
  if (gap.field!=="routine") return;
  const items=currentDetails(memory.details??[],graph,gap.person,now)
    .filter(d=>d.kind==="routine" && relevant(d.value,gap));
  if (!items.length) return;
  return {evidence:{member:items[0].member,kind:"routine" as const},
    text:items.map(item=>"„"+item.value+"“").join("\n")};
}

export function readDetail(query:DetailRead,current:string,family:Snapshot,memory:Memory,revision:string|null,
  now:Date,focus?:Focus):Read|undefined {
  const {graph}=family;
  const {person,relative,field}=query;
  const names=graph.members.map(m=>key(m.name));
  let name:string;
  if (relative) {
    if (person || omittedHop(current,1) || namesOtherPerson(current,names)) return;
    const matches=relatives(graph,roles[relative]);
    if (matches.length!==1) return;
    name=key(matches[0].name);
  } else if (person) {
    if (!mentionsName(current,person) || namesOtherPerson(current,names,key(person)) || omittedHop(current,0)) return;
    name=key(person);
  } else {
    if (!focus || !validContinuation(focus,current,family,revision,memory.notes) || omittedHop(current,0)) return;
    name=focus.person;
  }
  const items=currentDetails(memory.details??[],graph,name,now).filter(d=>d.kind===field);
  if (!items.length) return;
  const member=graph.members.find(m=>m.id===items[0].member)!;
  const values=items.map(d=>"„"+d.value+"“");
  const text=values.length===1 ? values[0] :
    "Das hast du mir zu "+member.name+" gesagt\n"+values.map(v=>"• "+v).join("\n");
  return {text,person:name,evidence:{member:member.id,kind:field}};
}

// Only the encrypted focus contains the pointer. Re-read all evidence locally.
export function explainRecall(focus:Focus,current:string,family:Snapshot,memory:Memory,revision:string|null,now:Date) {
  const ref=focus.evidence;
  if (!ref || !validContinuation(focus,current,family,revision,memory.notes) || omittedHop(current,0)) return;
  const member=family.graph.members.find(m=>m.id===ref.member);
  if (!member || key(member.name)!==focus.person) return;
  const date=(iso:string)=>new Date(iso).toLocaleDateString("de-DE",{timeZone:"Europe/Berlin"});
  if (ref.kind==="school") {
    const known=recallEducation(memory.learning??[],family.graph,member.name,memory.notes,now);
    if (known?.kind!=="current" || known.memberId!==ref.member) return;
    const when=date(known.fact.observed);
    return known.fact.source==="text"
      ? "Du hast mir am "+when+" hier im Chat von "+member.name+" und der Schule erzählt."
      : "Das stand in deiner Sprachnachricht vom "+when+". Du hast die Abschrift hier bestätigt.";
  }
  const details=currentDetails(memory.details??[],family.graph,member.name,now).filter(d=>d.kind===ref.kind && relevant(d.value,focus));
  if (!details.length) return;
  const dates=[...new Set(details.map(d=>date(d.observed)))];
  return "Du hast mich hier am "+dates.join(" und am ")+" gebeten, mir das für "+member.name+" zu merken.";
}
