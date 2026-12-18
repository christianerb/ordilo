import {z} from "zod";
import {key} from "./family-graph";
import {mentionsName, namesOtherPerson} from "./family-names";

// Suggestions only. The caller must revalidate consent, revisions and authority before any write.
export const observationSchema = z.strictObject({
  speechAct:z.enum(["assertion","answer","request","question","quotation","speculation","other"]),
  intent:z.enum(["statement","correction","short_answer","ignore"]),
  field:z.enum(["school","daycare","none"]),
  person:z.string().nullable(),
  value:z.string().nullable(),
});

type Member = {id:string; name:string};
type Gap = {field:"education"; memberId:string; revision:string; expiresAt:number};
export type ObservationInput = {
  text:string;
  members:readonly Member[];
  revision:string;
  now:number;
  gap?:Gap;
};

const normalize = (s:string) => key(s.normalize("NFC"));

function unique(input:ObservationInput, name:string) {
  const members=input.members.filter(m=> normalize(m.name)===normalize(name));
  return members.length === 1 ? members[0] : undefined;
}

function activeGap(input:ObservationInput) {
  const {gap,revision,now}=input;
  if (gap?.field!=="education" || !revision || gap.revision!==revision || !(now<gap.expiresAt)) return;
  const member=input.members.find(m=>m.id===gap.memberId);
  return member && unique(input,member.name);
}

// No roster, previous message, identifiers or saved values go to the model.
export function observationPrompt(input:ObservationInput) {
  return {text:input.text, answeringEducationGap:!!activeGap(input) &&
    !namesOtherPerson(input.text,input.members.map(m=>m.name))};
}

export function groundObservation(input:ObservationInput, raw:unknown) {
  const parsed=observationSchema.safeParse(raw);
  if (!parsed.success) return null;
  const {speechAct,intent,field,person,value}=parsed.data;
  if (speechAct !== (intent==="short_answer" ? "answer" : "assertion")) return null;
  if (intent==="ignore" || field!=="school" || !value || value.length>100 ||
    !/^[\p{L}][\p{L}\p{M}\p{N} .’'\-]*$/u.test(value) || /\p{N}{4}/u.test(value) || value!==value.trim()) return null;

  const text=input.text.normalize("NFC").trim();
  const literal=value.normalize("NFC");
  // Reject partial tokens and adjacent name components. Prefer abstention
  // when the proposed span appears more than once.
  const [before,after,...extra] = text.split(literal);
  if (after===undefined || extra.length || /[\p{L}\p{M}\p{N}-]$/u.test(before) ||
      /^[\p{L}\p{M}\p{N}-]/u.test(after) || /^\s+[\p{Lu}\p{N}]/u.test(after) ||
      /(?:^|\s)[\p{Lu}\p{N}][\p{L}\p{M}\p{N}-]*\s+$/u.test(before)) return null;
  const short=intent==="short_answer";
  if (short && (person!==null || (text!==literal && text!==literal+"."))) return null;
  const member=short ? activeGap(input) : person && text.includes(person.normalize("NFC")) &&
    mentionsName(text,person) && unique(input,person);
  if (!member || namesOtherPerson(text,input.members.map(m=>m.name),short ? undefined : key(member.name))) return null;
  if (mentionsName(literal,member.name)) return null;
  return {memberId:member.id, field, value:literal, correction:intent==="correction"};
}
