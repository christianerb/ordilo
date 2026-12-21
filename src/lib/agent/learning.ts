import { z } from "zod";
import { key, relatives, type FamilyGraph } from "./family-graph";
import { familyFacts, matchesFact } from "./family-context";

const permission = z.strictObject({
  memberId: z.uuid(),
  since: z.iso.datetime(),
  relationship:z.enum(["self","child"]).optional(),
  conflict:z.strictObject({observed:z.iso.datetime(),event:z.string().regex(/^[a-f0-9]{64}$/)}).optional(),
  fact: z.strictObject({
    value: z.string().min(1).max(100),
    institution: z.literal("school"),
    source: z.enum(["text", "confirmed_transcript"]),
    event: z.string().regex(/^[a-f0-9]{64}$/),
    observed: z.iso.datetime(),
    validUntil: z.iso.datetime(),
    sharedBy: z.string().min(1).max(40).optional(),
  }).optional(),
});

const maxGrants = 10;
export const learningSchema = z.array(permission).max(maxGrants);
export type Learning = z.infer<typeof learningSchema>;
type Grant = Learning[number];
export type LearnedFact = NonNullable<Grant["fact"]>;

export function learningCommand(text: string) {
  const input = key(text);
  if (input === "automatisches lernen") return {kind:"learningStatus"} as const;
  if (input === "lernen aus") return {kind:"learningOff"} as const;
  if (input === "lernen an") return {kind:"learningOn"} as const;
  const match = /^(schulwissen erlauben|schulwissen löschen) für ([\p{L}\p{M} -]{1,100})$/u.exec(input);
  if (match) return {kind:"educationPermission", name:match[2].trim(), allow:match[1]==="schulwissen erlauben"} as const;
}
type Control = NonNullable<ReturnType<typeof learningCommand>>;

// Each grant is local to the authenticated actor's sealed, connection-specific memory.
export function eligible(graph: FamilyGraph, id: string) {
  const member = graph.members.find(m => m.id === id);
  if (!member || graph.members.filter(m => key(m.name) === key(member.name)).length !== 1) return;
  if (graph.members.filter(m=>m.linked_user_id===graph.actor).length!==1) return;
  if (member.linked_user_id === graph.actor ||
    (!member.linked_user_id && relatives(graph,"kinder").some(m => m.id === id))) return member;
}

// Do not transfer a grant across a change of identity or relationship.
export function authorizedMember(graph:FamilyGraph,grant:Grant) {
  const member=eligible(graph,grant.memberId);
  if (!member || grant.relationship!==(member.linked_user_id===graph.actor?"self":"child")) return;
  return member;
}

function active(grant:Grant,now:Date) {
  const record=grant.conflict ?? grant.fact;
  if (!record) return;
  const observed=Date.parse(record.observed);
  const end=Date.parse(validUntil(new Date(observed)));
  if (observed<Date.parse(grant.since) || observed>now.getTime() || now.getTime()>=end) return;
  if (grant.conflict) return {kind:"conflict"} as const;
  if (grant.fact && Date.parse(grant.fact.validUntil)<=end && now.getTime()<Date.parse(grant.fact.validUntil))
    return {kind:"current",fact:grant.fact} as const;
}

export function controlLearning(current: Learning, command: Control, now: Date, graph?: FamilyGraph):
  {text:string; updated?:Learning; memberId?:string; allow?:boolean} {
  if (command.kind === "learningOff")
    return {text:"Automatisches Lernen ist aus. Die gelernten Angaben habe ich gelöscht. Deine Notizen bleiben.", updated:[]};
  if (command.kind === "learningOn")
    return {text:"Automatisches Lernen ist wieder an. Ich merke mir Pläne, Hobbys, Vorlieben, Routinen, Freundschaften und Schulangaben für dich und deine Kinder im gemeinsamen Familiengedächtnis. Mit „Lernen aus“ stoppst du das wieder.", updated:current};
  if (!graph) return {text:"Ich kann die Familienprofile gerade nicht prüfen. Mit „Lernen aus“ löschst du alles automatisch Gelernte."};
  if (command.kind === "learningStatus") {
    const details = current.map(grant => {
      const member = authorizedMember(graph,grant);
      if (!member) return "Profil nicht mehr eindeutig. Mit „Lernen aus“ kannst du alle Freigaben löschen.";
      const state=active(grant,now);
      if (state?.kind==="conflict") return member.name+" – welche Schule ist gerade aktuell?";
      const fact=state?.fact;
      if (!fact) return member.name + " – freigegeben, keine aktuelle Angabe";
      const date = new Date(fact.observed).toLocaleDateString("de-DE",{timeZone:"Europe/Berlin"});
      return member.name + " – " + fact.value + " (aus " +
        (fact.source === "text" ? "deiner Nachricht" : "deinem bestätigten Transkript") + " vom " + date + ")";
    });
    return {text:[details.length ? details.join("\n") : "Automatisches Lernen ist aus.",
      "Wenn du es erlaubst, prüfe ich deine Nachrichten hier per KI auf Schulangaben. Ich nutze sie bis zu einem Jahr im gemeinsamen Familiengedächtnis. Für jede Person entscheidest du einzeln.",
      "Schreib „Schulwissen erlauben für“ oder „Schulwissen löschen für“ mit dem Namen. „Lernen aus“ beendet das Lernen und löscht alle gelernten Angaben."].join("\n\n")};
  }
  const matches = graph.members.filter(m => key(m.name) === command.name);
  if (matches.length !== 1) return {text:"Ich kann den Namen nicht eindeutig zuordnen. Mit „Lernen aus“ beendest du alle Freigaben."};
  const member = matches[0];
  const rest = current.filter(g => g.memberId !== member.id);
  if (!command.allow) return {text:"Die Freigabe und das gelernte Schulwissen sind gelöscht.", updated:rest, memberId:member.id, allow:false};
  if (!eligible(graph, member.id)) return {text:"Das geht nur für dich selbst oder ein direkt zugeordnetes Kind ohne eigenes Konto."};
  if (current.some(g=>g.memberId===member.id && authorizedMember(graph,g))) return {text:"Das hast du schon erlaubt.", memberId:member.id, allow:true};
  if (rest.length >= maxGrants) return {text:"Bitte entferne zuerst eine Freigabe."};
  return {text:"Ab jetzt merke ich mir Schulangaben für diese Person im gemeinsamen Familiengedächtnis. „Lernen aus“ löscht sie wieder.",
    updated:[...rest,{memberId:member.id,relationship:member.linked_user_id===graph.actor?"self":"child",since:now.toISOString()}], memberId:member.id, allow:true};
}

export function validUntil(observed: Date) {
  const end = new Date(observed);
  end.setUTCFullYear(end.getUTCFullYear()+1);
  return end.toISOString();
}

export function learn(current: Learning, graph: FamilyGraph, memberId: string, fact: LearnedFact,
  correction: boolean, now: Date, autoAllow = false): Learning | undefined {
  let grant = current.find(g => g.memberId === memberId);
  let list = current;
  if (!grant && autoAllow && current.length < maxGrants) {
    const member = eligible(graph, memberId);
    if (member) {
      grant = {
        memberId: member.id,
        relationship: member.linked_user_id === graph.actor ? "self" : "child",
        since: new Date(0).toISOString(),
      };
      list = [...current, grant];
    }
  }
  if (!grant || Date.parse(fact.validUntil)>Date.parse(validUntil(new Date(fact.observed))) || !authorizedMember(graph,grant) || Date.parse(fact.observed) < Date.parse(grant.since) || Date.parse(fact.observed)>now.getTime() ||
      Date.parse(fact.validUntil)<=now.getTime() || list.some(g => g.fact?.event === fact.event || g.conflict?.event===fact.event)) return;
  const last=grant.conflict ?? grant.fact;
  if (last && Date.parse(last.observed)>Date.parse(fact.observed)) return;
  const previous=active(grant,now);
  const same=previous?.kind==="current" && key(previous.fact.value)===key(fact.value);
  // Never pick a winner by arrival order. Discard both values until clarification.
  const simultaneous=last && Date.parse(last.observed)===Date.parse(fact.observed);
  const next=previous && !same && (!correction || simultaneous)
    ? {...grant,fact:undefined,conflict:{event:fact.event,observed:fact.observed}}
    : {...grant,conflict:undefined,fact};
  return learningSchema.parse(list.map(g=>g===grant?next:g));
}

export function recallEducation(current: Learning, graph: FamilyGraph, name: string, notes: string[], now: Date, relation?:string) {
  const person=graph.members.find(m=>key(m.name)===key(name));
  const grant=current.find(g=>g.memberId===person?.id);
  if (!person || !grant || !authorizedMember(graph,grant)) return;
  if (relation) {
    const linked=relatives(graph,relation);
    if (linked.length!==1 || linked[0].id!==person.id) return;
  }
  if (familyFacts(notes).some(f=>key(f.person)===key(name) && matchesFact(f,{kind:"family",field:"school",person:name}))) return;
  const state=active(grant,now);
  if (state) return {...state,name:person.name,memberId:person.id};
}
