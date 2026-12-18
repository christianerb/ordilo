import { z } from "zod";
import { key, relatives, type FamilyGraph } from "./family-graph";
import { familyFacts, matchesFact } from "./family-context";

const permission = z.strictObject({
  memberId: z.uuid(),
  since: z.iso.datetime(),
  fact: z.strictObject({
    value: z.string().min(1).max(100),
    institution: z.literal("school"),
    source: z.enum(["text", "confirmed_transcript"]),
    event: z.string().regex(/^[a-f0-9]{64}$/),
    observed: z.iso.datetime(),
    validUntil: z.iso.datetime(),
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
  const match = /^(schulwissen erlauben|schulwissen löschen) für ([\p{L}\p{M} -]{1,100})$/u.exec(input);
  if (match) return {kind:"educationPermission", name:match[2].trim(), allow:match[1]==="schulwissen erlauben"} as const;
}
type Control = NonNullable<ReturnType<typeof learningCommand>>;

// Each grant is local to the authenticated actor's sealed, connection-specific memory.
export function eligible(graph: FamilyGraph, id: string) {
  const member = graph.members.find(m => m.id === id);
  if (!member || graph.members.filter(m => key(m.name) === key(member.name)).length !== 1) return;
  if (member.linked_user_id === graph.actor ||
    (!member.linked_user_id && relatives(graph,"kinder").some(m => m.id === id))) return member;
}

export function controlLearning(current: Learning, command: Control, now: Date, graph?: FamilyGraph):
  {text:string; updated?:Learning} {
  if (command.kind === "learningOff")
    return {text:"Automatisches Lernen ist aus. Die gelernten Angaben habe ich gelöscht. Deine Notizen bleiben.", updated:[]};
  if (!graph) return {text:"Ich kann die Familienprofile gerade nicht prüfen. Mit „Lernen aus“ löschst du alles automatisch Gelernte."};
  if (command.kind === "learningStatus") {
    const details = current.map(grant => {
      const member = eligible(graph, grant.memberId);
      if (!member) return "Profil nicht mehr eindeutig. Mit „Lernen aus“ kannst du alle Freigaben löschen.";
      const fact = grant.fact;
      if (!fact || Date.parse(fact.validUntil) <= now.getTime()) return member.name + " – freigegeben, keine aktuelle Angabe";
      const date = new Date(fact.observed).toLocaleDateString("de-DE",{timeZone:"Europe/Berlin"});
      return member.name + " – " + fact.value + " (aus " +
        (fact.source === "text" ? "deiner Nachricht" : "deinem bestätigten Transkript") + " vom " + date + ")";
    });
    return {text:[details.length ? details.join("\n") : "Automatisches Lernen ist aus.",
      "Wenn du es erlaubst, prüfe ich deine Nachrichten hier per KI auf Schulangaben. Ich nutze sie bis zu einem Jahr nur in diesem Chat. Für jede Person entscheidest du einzeln.",
      "Schreib „Schulwissen erlauben für“ oder „Schulwissen löschen für“ mit dem Namen. „Lernen aus“ beendet das Lernen und löscht alle gelernten Angaben."].join("\n\n")};
  }
  const matches = graph.members.filter(m => key(m.name) === command.name);
  if (matches.length !== 1) return {text:"Ich kann den Namen nicht eindeutig zuordnen. Mit „Lernen aus“ beendest du alle Freigaben."};
  const member = matches[0];
  const rest = current.filter(g => g.memberId !== member.id);
  if (!command.allow) return {text:"Die Freigabe und das gelernte Schulwissen sind gelöscht.", updated:rest};
  if (!eligible(graph, member.id)) return {text:"Das geht nur für dich selbst oder ein direkt zugeordnetes Kind ohne eigenes Konto."};
  if (rest.length < current.length) return {text:"Das hast du schon erlaubt."};
  if (rest.length >= maxGrants) return {text:"Bitte entferne zuerst eine Freigabe."};
  return {text:"Ab jetzt merke ich mir Schulangaben für diese Person nur in diesem Chat. „Lernen aus“ löscht sie wieder.",
    updated:[...rest,{memberId:member.id,since:now.toISOString()}]};
}

export function validUntil(observed: Date) {
  const end = new Date(observed);
  end.setUTCFullYear(end.getUTCFullYear()+1);
  return end.toISOString();
}

export function learn(current: Learning, graph: FamilyGraph, memberId: string, fact: LearnedFact,
  correction: boolean, now: Date): Learning | undefined {
  const grant = current.find(g => g.memberId === memberId);
  if (!grant || Date.parse(fact.validUntil)>Date.parse(validUntil(new Date(fact.observed))) || !eligible(graph,memberId) || Date.parse(fact.observed) < Date.parse(grant.since) || Date.parse(fact.observed)>now.getTime() ||
      Date.parse(fact.validUntil)<=now.getTime() || current.some(g => g.fact?.event === fact.event)) return;
  if (grant.fact && (Date.parse(grant.fact.observed) >= Date.parse(fact.observed) ||
      (Date.parse(grant.fact.validUntil)>now.getTime() && (!correction || key(grant.fact.value) === key(fact.value))))) return;
  return learningSchema.parse(current.map(g => g === grant ? {...grant,fact} : g));
}

export function recallEducation(current: Learning, graph: FamilyGraph, name: string, notes: string[], now: Date) {
  const person = graph.members.find(m => key(m.name) === key(name));
  if (!person || !eligible(graph,person.id) ||
      familyFacts(notes).some(f => key(f.person) === key(name) && matchesFact(f,{kind:"family",field:"school",person:name}))) return;
  const fact = current.find(g => g.memberId === person.id)?.fact;
  if (fact && Date.parse(fact.validUntil)>now.getTime()) return {name:person.name,value:fact.value};
}
