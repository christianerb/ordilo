import {z} from "zod";
import {key,type FamilyGraph} from "./family-graph";
import {eligible} from "./learning";
import {masked} from "./conversation";

import { maxDetails } from "@/lib/family-memory/limits";
export const lifetimes={role:365,routine:90,preference:180,event:7,friend:90,hobby:180} as const;
const labels={role:"Rolle",routine:"Routine",preference:"Vorliebe",event:"Ereignis",friend:"Freundschaft",hobby:"Hobby"} as const;
export type DetailKind=keyof typeof labels;
const categories = ["Farbe","Obst","Eissorte","Getränk","Tier","Buch","Gericht","Sportart","Musik","Blume"] as const;
export function preferenceCategory(text:string) {
  const tokens=(key(text).match(/[\p{L}]+/gu)??[]).map(word=>word.replace(/^lieblings/,""));
  const matches=categories.filter(category=>tokens.includes(key(category)) ||
    (category==="Eissorte" && tokens.includes("eis")) || (category==="Obst" && tokens.includes("frucht")));
  return matches.length===1 ? matches[0] : undefined;
}

// Compatibility for literal values saved before a category was recorded.
export function literalCategory(value:string) {
  if (/\b(?:rot|orangefarben|gelb|grün|blau|lila|violett|rosa|pink|türkis|braun|schwarz|weiß|grau)$/iu.test(value)) return "Farbe";
  const last=key(value).match(/[\p{L}]+/gu)?.at(-1);
  if (last==="eis" || (last && /^(?:erdbeer|himbeer|heidelbeer|brombeer|kirsch|schoko|joghurt|nuss|milch|walnuss|stracciatella|vanille|sahne|karamell|mango|bananen?|pistazien?|zitronen?|wasser|frucht|kokos|haselnuss|maracuja|apfel|birne|pfirsich|orangen?|minz)eis$/u.test(last))) return "Eissorte";
  return preferenceCategory(value);
}

export const detailSchema=z.strictObject({
  member:z.uuid(),kind:z.enum(["role","routine","preference","event","friend","hobby"]),
  value:z.string().min(1).max(120),observed:z.iso.datetime(),
  category:z.enum(categories).optional(),
  source:z.enum(["text","confirmed_transcript"]).optional(),
  relationship:z.enum(["self","child"]),
  sharedBy:z.string().min(1).max(40).optional(),
});
type Detail=z.infer<typeof detailSchema>;
const kinds=Object.keys(labels) as DetailKind[];

export const noteKey=(value:string)=>key(value).replace(/[.!]+$/u,"");

export function detailCommand(text:string) {
  const match=/^(merke? dir|vergiss|bestätige)\s+([\p{L}]+)\s+für\s+([\p{L}\p{M} -]+):\s*(.+)$/iu.exec(text);
  if (!match) return;
  const field=kinds.find(k=>key(labels[k])===key(match[2]));
  if (field) return {kind:"detail",field,name:key(match[3]),remove:key(match[1])==="vergiss",...(key(match[1])==="bestätige"?{renew:true as const}:{}),value:match[4].trim()} as const;
}

export function currentDetails(items:Detail[],graph:FamilyGraph,person:string,now:Date) {
  const matches=graph.members.filter(m=>key(m.name)===key(person));
  if (matches.length!==1) return [];
  const member=matches[0];
  const direct=Boolean(eligible(graph,member.id));
  const actorLinked=graph.members.filter(m=>m.linked_user_id===graph.actor).length===1;
  const sharedPartner=!direct && actorLinked && member.linked_user_id!==null;
  if (!direct && !sharedPartner) return [];
  return items.filter(item=>{
    const age=now.getTime()-Date.parse(item.observed);
    if (item.member!==member.id || age<0 || age>=lifetimes[item.kind]*86400000) return false;
    if (direct) return item.relationship===(member.linked_user_id===graph.actor?"self":"child");
    return Boolean(item.sharedBy) && item.relationship==="self";
  });
}

export const givenName=(value:string)=>/^\p{Lu}[\p{L}\p{M}-]{1,31}$/u.test(value);

export function activeDetails(items:Detail[],now:Date) {
  return items.filter(d=>Date.parse(d.observed)+lifetimes[d.kind]*86400000>now.getTime());
}

export function editDetail(items:Detail[],command:NonNullable<ReturnType<typeof detailCommand>>,now:Date,graph?:FamilyGraph,automatic=false,category?:Detail["category"]) {
  const members=graph?.members.filter(m=>key(m.name)===command.name);
  if (!graph || members?.length!==1) return {text:"Wen meinst du genau? Ich brauche ein eindeutiges Familienprofil."};
  const member=members[0],value=command.value;
  const rest=items.filter(d=>!(d.member===member.id && d.kind===command.field && noteKey(d.value)===noteKey(value) &&
    (!automatic || !d.category || d.category===category)));
  if (command.remove && items.length-rest.length>1) return {text:"Mehrere Angaben passen. Bitte lösche die gewünschte Angabe im Familiengedächtnis der App."};
  if (command.remove) return {text:"Falls die Angabe vorhanden war, ist sie jetzt gelöscht.",updated:rest};
  if (!eligible(graph,member.id)) return {text:"Das geht nur für dich oder ein direkt zugeordnetes Kind ohne eigenes Konto."};
  if (!value || value.length>120 || masked(value)!==value || /[\p{Cc}\p{Cf}<>?]|https?:|\p{N}{4}|passwort|kennwort|\bpin\b|token|geheim|code|api[- ]?key/iu.test(value))
    return {text:"Schreib bitte eine kurze Angabe ohne Zugangsdaten oder Codes."};
  if (command.field==="friend" && !givenName(value))
    return {text:"Bitte nenne nur einen Vornamen."};
  const active=activeDetails(rest,now).filter(d=>automatic || !d.source || d.member!==member.id || d.kind!==command.field);
  if (active.length>=maxDetails) return {text:"Bitte lösche zuerst eine ältere Angabe."};
  const speakerName=graph.members.find(m=>m.linked_user_id===graph.actor)?.name?.trim().slice(0,40);
  const item=detailSchema.parse({kind:command.field,member:member.id,value,observed:now.toISOString(),
    relationship:member.linked_user_id===graph.actor?"self":"child",
    ...(speakerName ? {sharedBy:speakerName} : {})});
  return {text:"Für "+member.name+" merke ich mir „"+value+"“ für "+lifetimes[item.kind]+" Tage. Deine Familie kann das in Ordilo sehen.",updated:[...active,item]};
}

export function showDetails(items:Detail[],graph:FamilyGraph,now:Date) {
  return graph.members.flatMap(member=>currentDetails(items,graph,member.name,now)
    .map(item=>labels[item.kind]+" für "+member.name+": "+item.value));
}
