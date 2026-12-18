import {z} from "zod";
import {key,type FamilyGraph} from "./family-graph";
import {eligible} from "./learning";
import {masked} from "./conversation";

// Automatic details require a separate scoped grant.
const lifetimes={role:365,routine:90,preference:180,event:7,friend:90,hobby:180} as const;
const labels={role:"Rolle",routine:"Routine",preference:"Vorliebe",event:"Ereignis",friend:"Freundschaft",hobby:"Hobby"} as const;
export type DetailKind=keyof typeof labels;
export const detailSchema=z.strictObject({
  member:z.uuid(),kind:z.enum(["role","routine","preference","event","friend","hobby"]),
  value:z.string().min(1).max(120),observed:z.iso.datetime(),
  source:z.enum(["text","confirmed_transcript"]).optional(),
  relationship:z.enum(["self","child"]),
});
type Detail=z.infer<typeof detailSchema>;
const kinds=Object.keys(labels) as DetailKind[];

export const noteKey=(value:string)=>key(value).replace(/[.!]+$/u,"");

export function detailCommand(text:string) {
  const match=/^(merke? dir|vergiss)\s+([\p{L}]+)\s+für\s+([\p{L}\p{M} -]+):\s*(.+)$/iu.exec(text);
  if (!match) return;
  const field=kinds.find(k=>key(labels[k])===key(match[2]));
  if (field) return {kind:"detail",field,name:key(match[3]),remove:key(match[1])==="vergiss",value:match[4].trim()} as const;
}

export function currentDetails(items:Detail[],graph:FamilyGraph,person:string,now:Date) {
  const member=graph.members.find(m=>key(m.name)===key(person));
  if (!member || !eligible(graph,member.id)) return [];
  return items.filter(item=>{
    const age=now.getTime()-Date.parse(item.observed);
    return item.member===member.id && item.relationship===(member.linked_user_id===graph.actor?"self":"child") &&
      age>=0 && age<lifetimes[item.kind]*86400000;
  });
}

export const givenName=(value:string)=>/^\p{Lu}[\p{L}\p{M}-]{1,31}$/u.test(value);

export function activeDetails(items:Detail[],now:Date) {
  return items.filter(d=>Date.parse(d.observed)+lifetimes[d.kind]*86400000>now.getTime());
}

export function editDetail(items:Detail[],command:NonNullable<ReturnType<typeof detailCommand>>,now:Date,graph?:FamilyGraph,automatic=false) {
  const members=graph?.members.filter(m=>key(m.name)===command.name);
  if (!graph || members?.length!==1) return {text:"Wen meinst du genau? Ich brauche ein eindeutiges Familienprofil."};
  const member=members[0],value=command.value;
  const rest=items.filter(d=>!(d.member===member.id && d.kind===command.field && noteKey(d.value)===noteKey(value)));
  if (command.remove) return {text:"Falls die Angabe vorhanden war, ist sie jetzt gelöscht.",updated:rest};
  if (!eligible(graph,member.id)) return {text:"Das geht nur für dich oder ein direkt zugeordnetes Kind ohne eigenes Konto."};
  if (!value || value.length>120 || masked(value)!==value || /[\p{Cc}\p{Cf}<>?]|https?:|\p{N}{4}|passwort|kennwort|\bpin\b|token|geheim|code|api[- ]?key/iu.test(value))
    return {text:"Schreib bitte eine kurze Angabe ohne Zugangsdaten oder Codes."};
  if (command.field==="friend" && !givenName(value))
    return {text:"Bitte nenne nur einen Vornamen."};
  const active=activeDetails(rest,now).filter(d=>automatic || !d.source || d.member!==member.id || d.kind!==command.field);
  if (active.length>=12) return {text:"Bitte lösche zuerst eine ältere Angabe."};
  const item=detailSchema.parse({kind:command.field,member:member.id,value,observed:now.toISOString(),
    relationship:member.linked_user_id===graph.actor?"self":"child"});
  return {text:"Für "+member.name+" merke ich mir „"+value+"“ für "+lifetimes[item.kind]+" Tage. Das bleibt in diesem Chat.",updated:[...active,item]};
}

export function showDetails(items:Detail[],graph:FamilyGraph,now:Date) {
  return graph.members.flatMap(member=>currentDetails(items,graph,member.name,now)
    .map(item=>labels[item.kind]+" für "+member.name+": "+item.value));
}
