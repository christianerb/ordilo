import { berlinDay } from "@/lib/berlin-date";
import { advisorSettings, pruneSettings } from "./initiative-preferences";
import { activeEpisodes, episodes } from "./episodes";
import { caseBook, caseCommand, editCases } from "./cases";
import { privateNoteCommand, editPrivateNotes } from "./private-notes";
import { planGrant, planCommand, controlPlans, decisionsAt } from "./plan-history";
import { isEverydayAllowed, everydayGrant, everydayKind, everydayCommand, everydayStatus, controlEveryday } from "./everyday";
import {currentDetails,activeDetails,noteKey,detailSchema,detailCommand,editDetail,showDetails} from "./personal-details";
import { familyRequests, requestCommand, editRequests, type RequestCommand } from "./family-requests";
import { authorizedMember, controlLearning, learningCommand, learningSchema, recallEducation } from "./learning";
import { topicCommand, topicSchema, topicTurn } from "./topics";
import { key, profileAnswer, type FamilyGraph, type ProfileQuery } from "./family-graph";
import { type KnowledgeGap, familyAnswer, type Question } from "./family-context";
import { shoppingCommand, shoppingList, editShopping } from "./shopping";
import { z } from "zod";

import { maxNotes, maxDetails } from "@/lib/family-memory/limits";
export { maxNotes };
const noteSources = z.array(z.strictObject({
  key: z.string().length(64), actor: z.uuid(), at: z.iso.datetime(), learned: z.literal(true).optional(),
})).max(maxNotes).optional();
export const memorySchema = z.strictObject({
  version: z.literal(1),
  cases: caseBook.optional(),
  episodes: episodes.optional(),
  privateNotes: z.array(z.string().min(1).max(160)).max(20).optional(),
  learningOff: z.boolean().optional(),
  disabledPlans: z.array(z.uuid()).max(16).optional(),
  disabledEducation: z.array(z.uuid()).max(16).optional(),
  disabledEveryday: z.array(z.strictObject({ memberId: z.uuid(), field: everydayKind })).max(32).optional(),
  shopping: shoppingList.optional(),
  learning: learningSchema.optional(),
  plans:z.array(planGrant).max(8).optional(),
  everyday:z.array(everydayGrant).max(20).optional(),
  details:z.array(detailSchema).max(maxDetails).optional(),
  requests: familyRequests.optional(),
  topics: z.array(topicSchema).max(5).optional(),
  notes: z.array(z.string().min(1).max(160)).max(maxNotes),
  noteSources,
  emojis: z.boolean().optional(),
  planHints:z.boolean().optional(),
  initiative:z.boolean().optional(),
  advisor: advisorSettings.optional(),
  tone:z.enum(["direct","warm"]).optional(),
  short: z.boolean().optional(),
});
export const personalMemorySchema = z.strictObject({
  version: z.literal(1),
  cases: caseBook.optional(),
  episodes: episodes.optional(),
  privateNotes: z.array(z.string().min(1).max(160)).max(20).optional(),
  learningOff: z.boolean().optional(),
  disabledPlans: z.array(z.uuid()).max(16).optional(),
  disabledEducation: z.array(z.uuid()).max(16).optional(),
  disabledEveryday: z.array(z.strictObject({ memberId: z.uuid(), field: everydayKind })).max(32).optional(),
  emojis: z.boolean().optional(),
  planHints: z.boolean().optional(),
  initiative: z.boolean().optional(),
  advisor: advisorSettings.optional(),
  tone: z.enum(["direct", "warm"]).optional(),
  short: z.boolean().optional(),
});

export const sharedFamilyMemorySchema = z.strictObject({
  version: z.literal(1),
  shopping: shoppingList.optional(),
  learning: learningSchema.optional(),
  plans: z.array(planGrant).max(8).optional(),
  everyday: z.array(everydayGrant).max(20).optional(),
  details: z.array(detailSchema).max(maxDetails).optional(),
  requests: familyRequests.optional(),
  topics: z.array(topicSchema).max(5).optional(),
  notes: z.array(z.string().min(1).max(160)).max(maxNotes),
  noteSources,
});

export type Memory = z.infer<typeof memorySchema>;
export type PersonalMemory = z.infer<typeof personalMemorySchema>;
export type SharedFamilyMemory = z.infer<typeof sharedFamilyMemorySchema>;
export type Preferences = Pick<Memory, "short" | "emojis" | "tone">;

export function splitMemory(memory: Memory): { personal: PersonalMemory; shared: SharedFamilyMemory } {
  const personal: PersonalMemory = {
    version: 1,
    ...(memory.episodes?.length ? { episodes: memory.episodes } : {}),
    ...(memory.cases ? { cases: memory.cases } : {}),
    ...(memory.privateNotes?.length ? { privateNotes: memory.privateNotes } : {}),
    ...(memory.learningOff !== undefined ? { learningOff: memory.learningOff } : {}),
    ...(memory.disabledPlans?.length ? { disabledPlans: memory.disabledPlans } : {}),
    ...(memory.disabledEducation?.length ? { disabledEducation: memory.disabledEducation } : {}),
    ...(memory.disabledEveryday?.length ? { disabledEveryday: memory.disabledEveryday } : {}),
    ...(memory.emojis !== undefined ? { emojis: memory.emojis } : {}),
    ...(memory.planHints !== undefined ? { planHints: memory.planHints } : {}),
    ...(memory.advisor && { advisor: memory.advisor }),
    ...(memory.initiative !== undefined ? { initiative: memory.initiative } : {}),
    ...(memory.tone !== undefined ? { tone: memory.tone } : {}),
    ...(memory.short !== undefined ? { short: memory.short } : {}),
  };
  const shared: SharedFamilyMemory = {
    version: 1,
    notes: memory.notes,
    ...(memory.noteSources?.length ? { noteSources: memory.noteSources } : {}),
    ...(memory.shopping?.length ? { shopping: memory.shopping } : {}),
    ...(memory.learning?.length ? { learning: memory.learning } : {}),
    ...(memory.plans?.length ? { plans: memory.plans } : {}),
    ...(memory.everyday?.length ? { everyday: memory.everyday } : {}),
    ...(memory.details?.length ? { details: memory.details } : {}),
    ...(memory.requests?.length ? { requests: memory.requests } : {}),
    ...(memory.topics?.length ? { topics: memory.topics } : {}),
  };
  return { personal, shared };
}

export function mergeMemory(
  personal: PersonalMemory | Memory | null,
  shared: SharedFamilyMemory | null,
): Memory {
  const base: PersonalMemory = personal ?? { version: 1 };
  const legacy: Memory | null = personal && "notes" in personal ? personal : null;
  const source: SharedFamilyMemory = shared ?? {
    version: 1,
    notes: legacy?.notes ?? [],
    noteSources: legacy?.noteSources,
    shopping: legacy?.shopping,
    learning: legacy?.learning,
    plans: legacy?.plans,
    everyday: legacy?.everyday,
    details: legacy?.details,
    requests: legacy?.requests,
    topics: legacy?.topics,
  };

  return memorySchema.parse({
    version: 1,
    ...(base.episodes?.length ? { episodes: base.episodes } : {}),
    ...(base.cases ? { cases: base.cases } : {}),
    ...(base.privateNotes?.length ? { privateNotes: base.privateNotes } : {}),
    ...(base.learningOff !== undefined ? { learningOff: base.learningOff } : {}),
    ...(base.disabledPlans?.length ? { disabledPlans: base.disabledPlans } : {}),
    ...(base.disabledEducation?.length ? { disabledEducation: base.disabledEducation } : {}),
    ...(base.disabledEveryday?.length ? { disabledEveryday: base.disabledEveryday } : {}),
    ...(base.emojis !== undefined ? { emojis: base.emojis } : {}),
    ...(base.planHints !== undefined ? { planHints: base.planHints } : {}),
    ...(base.advisor && { advisor: base.advisor }),
    ...(base.initiative !== undefined ? { initiative: base.initiative } : {}),
    ...(base.tone !== undefined ? { tone: base.tone } : {}),
    ...(base.short !== undefined ? { short: base.short } : {}),
    notes: source.notes,
    ...(source.noteSources?.length ? { noteSources: source.noteSources } : {}),
    ...(source.shopping?.length ? { shopping: source.shopping } : {}),
    ...(source.learning?.length ? { learning: source.learning } : {}),
    ...(source.plans?.length ? { plans: source.plans } : {}),
    ...(source.everyday?.length ? { everyday: source.everyday } : {}),
    ...(source.details?.length ? { details: source.details } : {}),
    ...(source.requests?.length ? { requests: source.requests } : {}),
    ...(source.topics?.length ? { topics: source.topics } : {}),
  });
}

export function hasSharedMemoryData(shared: SharedFamilyMemory): boolean {
  return shared.notes.length > 0 ||
    Boolean(shared.shopping?.length) ||
    Boolean(shared.learning?.length) ||
    Boolean(shared.plans?.length) ||
    Boolean(shared.everyday?.length) ||
    Boolean(shared.details?.length) ||
    Boolean(shared.requests?.length) ||
    Boolean(shared.topics?.length);
}

export function compactMemory(memory: Memory, now: Date, dropEnded = false): Memory {
  const details = memory.details ? activeDetails(memory.details, now) : undefined;
  let plans = memory.plans?.map(g => ({
    ...g,
    versions: g.versions.filter(v => Date.parse(v.expires) > now.getTime()),
  }));
  if (dropEnded && plans) {
    plans = plans.map(g => ({ ...g, versions: g.versions.filter(v => !v.ended) }));
  }
  return { ...memory, ...(memory.advisor && { advisor: pruneSettings(memory.advisor, berlinDay(now)) }), ...(memory.episodes ? { episodes:activeEpisodes(memory.episodes,now) } : {}), details, plans };
}

export function memoryCommand(input: string) {
  const personal = privateNoteCommand(input) ?? caseCommand(input);
  if (personal) return personal;
  const text = input.trim().replace(/^bitte +/i, "");
  if (/^(was hast du dir(?: über (?:mich|uns))? gemerkt|was weißt du über (?:mich|uns)|zeige? (?:mir )?(?:meine|unsere) notizen)[?!.]*$/i.test(text))
    return { kind: "show" } as const;
  if (/^vergiss alles(?:,? was du dir gemerkt hast)?[.!]*$/i.test(text)) return { kind: "clear" } as const;
  const page = /^(?:zeige? (?:mir )?)?(?:meine |unsere )?notizen seite ([1-9]\d?)[?!.]*$/i.exec(text);
  if (page) return {kind:"show", page:Number(page[1])} as const;
  const request = requestCommand(text);
  if (request) return request;
  const detail=detailCommand(text);
  if (detail) return detail;
  const plan=planCommand(text);
  if (plan) return plan;
  const extra=everydayCommand(text);
  if (extra) return extra;
  const learning = learningCommand(text);
  if (learning) return learning;
  const shopping = shoppingCommand(text);
  if (shopping) return shopping;
  const topic = topicCommand(text);
  if (topic) return topic;
  const lookup = /^(?:was hast du dir (?:noch )?(?:über|zu|zum thema)|was steht in meinen notizen (?:über|zu|zum thema)|such(?:e)? in meinen notizen nach) (.{2,100}?)\s*(?: gemerkt)?[?!.]*$/iu.exec(text);
  if (lookup) return { kind: "lookup", topic: lookup[1],
    ...(/\bzum thema\b/iu.test(text) ? { includeTopic:true } : {}) } as const;
  const emojis = /^(?:antworte (?:mir )?(?:bitte )?(?:ab jetzt )?)?(mit|ohne) emojis?[.!]*$/i.exec(text);
  if (emojis) return { kind: "style", emojis: emojis[1].toLowerCase() === "mit" } as const;
  const hints=/^planhinweise (an|aus)[.!]?$/iu.exec(text);
  if (hints) return {kind:"planHints",enabled:key(hints[1])==="an"} as const;
  const initiative=/^mitdenken (an|aus)[.!]?$/iu.exec(text);
  if (initiative) return {kind:"initiative",enabled:key(initiative[1])==="an"} as const;
  const tone=/^(?:antworte (?:mir )?(?:bitte )?(?:ab jetzt |wieder )?|antwortstil )(direkt|locker|standard)[.!]*$/iu.exec(text);
  if (tone) return {kind:"tone",tone:key(tone[1])==="direkt"?"direct":key(tone[1])==="locker"?"warm":undefined} as const;
  const length = /^antworte (?:mir )?(?:bitte )?(?:ab jetzt |immer |wieder )?(kurz|knapp|normal)[.!]*$/i.exec(text);
  if (length) return { kind: "length", short: length[1].toLowerCase() !== "normal" } as const;
  const replace = /^(?:ändere|korrigiere) (?:die |meine )?notiz [„"]([^“"]+)[“"] (?:in|zu) [„"]([^“"]+)[“"][.!]?$/iu.exec(text);
  if (replace) return { kind: "replace", previous: replace[1].trim(), note: replace[2].trim() } as const;
  const note = /^(?:antworte? bitte kurz[.!] +(?=merke? dir:))?(merk(?:e)? dir(?: bitte(?=:))?|vergiss)\b[\s:,]*([\s\S]*)$/i.exec(text);
  if (note) return { kind: /^v/i.test(text) ? "remove" : "add", note: note[2].trim() } as const;
}
// Recognize the delimiter on the parsed payload. A colon inside the
// speaker's sentence does not turn it into a structured command.
export function markedNote(text: string, command = memoryCommand(text)) {
  if (!command || (command.kind !== "add" && command.kind !== "remove") || !command.note) return false;
  const raw = text.trimEnd();
  return raw.endsWith(command.note) && raw.slice(0, -command.note.length).trimEnd().endsWith(":");
}

export type MemoryCommand = NonNullable<ReturnType<typeof memoryCommand>> | RequestCommand | { kind: "clearFamilyNotes" } | Question | { kind: "profiles"; query: ProfileQuery } |
  { kind: "cases"; action: "selection"; titles: string[] };

export const noteExists = ({ notes }: Memory, note: string) => notes.some(n => noteKey(n) === noteKey(note));

export type ListCopy = { title: string; empty: string; more: string };
export function editMemory(current: Memory, command: MemoryCommand, now: Date = new Date(), graph?: FamilyGraph, copy?: ListCopy, displayNote: (text: string) => string = text => text): { text: string; schoolMember?:string; gap?: KnowledgeGap; next?: Memory | null } {
  const { notes, short, emojis } = current;
  switch (command.kind) {
    case "cases": {
      if (command.action !== "selection") return editCases(current, command, now);
      const invalid = { text: "Nichts gespeichert. Wähle nur neue, kurze Zeilen bis 120 Zeichen ohne Zugangsdaten. Unter „Meine Vorgänge“ siehst du die belegten Plätze." };
      if (!command.titles.length || command.titles.length > 16) return invalid;
      let next = current;
      for (const title of command.titles) {
        const result = editCases(next, { kind: "cases", action: "create", title: title.trim().normalize("NFC") }, now);
        if (!result.next) return invalid;
        next = result.next;
      }
      return { next, text: "Privat gespeichert unter „Meine Vorgänge“\n" +
        next.cases!.entries.slice(-command.titles.length).map(i => "#" + i.id + " " + i.title).join("\n") };
    }
    case "privateNotes": return editPrivateNotes(current,command);
    case "detail": {
      if (command.renew) {
        const match = graph && currentDetails(current.details??[],graph,command.name,now)
          .filter(d=>d.kind==="routine" && d.value===command.value);
        if (!graph || command.field!=="routine" || match?.length!==1 ||
          !isEverydayAllowed(current,graph,match[0].member,"routine"))
          return {text:"Ich konnte diese Routine nicht eindeutig bestätigen. Bitte prüfe deine Notizen."};
        const details=current.details!.map(d=>d===match[0] ? {...d,observed:now.toISOString()} : d);
        return {text:"Danke! Die Routine gilt jetzt wieder für 90 Tage im Familiengedächtnis.",next:{...current,details}};
      }
      const result=editDetail(current.details??[],command,now,graph);
      // Legacy notes may have been stored before structured details existed.
      const remaining=command.remove ? notes.filter(note=>{
        const old=detailCommand("Vergiss "+note);
        return !old || old.field!==command.field || old.name!==command.name || noteKey(old.value)!==noteKey(command.value);
      }) : notes;
      if (!result.updated) return remaining.length===notes.length ? {text:result.text} :
        {text:"Die alte Notiz ist gelöscht. "+result.text,next:{...current,notes:remaining}};
      return {text:result.text,next:{...current,notes:remaining,details:result.updated}};
    }
    case "planPermission": return controlPlans(current,command,now,graph);
    case "everydayPermission": return controlEveryday(current,command,now,graph);
    case "familyRequest": return editRequests(current, command, now, graph);
    case "learningOff":
    case "learningOn":
    case "learningStatus":
    case "educationPermission": {
      const result = controlLearning(current.learning ?? [],command,now,graph);
      if (command.kind==="learningOff") return {text:result.text,next:{...current,learningOff:true,disabledPlans:undefined,disabledEducation:undefined,disabledEveryday:undefined,learning:[],everyday:[],plans:[],details:current.details?.filter(d=>!d.source)}};
      if (command.kind==="learningOn") return {text:result.text,next:{...current,learningOff:undefined,disabledPlans:undefined,disabledEducation:undefined,disabledEveryday:undefined}};
      if (command.kind==="learningStatus" && graph) {
        const school=current.learningOff ? "Automatisches Lernen ist aus." :
          (current.learning?.length ? result.text.split("\n\n")[0] : "Automatisches Lernen ist aktiv. Ich merke mir Schulangaben, Pläne und Alltagsdetails für dich und deine Kinder im gemeinsamen Familiengedächtnis.");
        const permissions=(current.plans??[]).map(g=>authorizedMember(graph,g)?.name).filter(Boolean);
        return {text:[school,everydayStatus(current,graph),permissions.length?"Pläne für "+permissions.join(", "):"",
          "Mit „Lernen aus“ löschst du alles automatisch Gelernte und schaltest das Lernen ab. Mit „Lernen an“ schaltest du es wieder ein."].filter(Boolean).join("\n\n")};
      }
      if (command.kind==="educationPermission" && result.memberId) {
        const disabled = (current.disabledEducation ?? []).filter(id => id !== result.memberId);
        if (result.allow === false) {
          return {text:result.text, next:{...current,learning:result.updated ?? current.learning,disabledEducation:[...disabled,result.memberId].slice(-16)}};
        }
        return {text:result.text, next:{...current,learningOff:undefined,learning:result.updated ?? current.learning,disabledEducation:disabled.length?disabled:undefined}};
      }
      return result.updated ? {text:result.text, next:{...current,learning:result.updated}} : {text:result.text};
    }
    case "topicChanges":
    case "topicOverview":
    case "topicHistory":
    case "progress":
    case "topics":
    case "checkpoint":
    case "resume":
    case "forgetTopic": {
      const result = topicTurn(current.topics ?? [],command,now);
      return result.updated ? { text: result.text, next: { ...current, topics: result.updated } } : { text: result.text };
    }
    case "profiles": return { text: graph ? profileAnswer(graph, command.query, now)
      : "Ich darf hier keine Familienprofile lesen. Deshalb kann ich das gerade nicht prüfen." };
    case "family": {
      let gap: KnowledgeGap | undefined;
      const text = familyAnswer(notes,command,graph, missing => { gap = missing; });
      if (graph && gap?.field === "school" && gap.institution !== "kita" && current.learning?.length) {
        const known = recallEducation(current.learning,graph,gap.person,notes,now,command.relation);
        if (known?.kind==="conflict") return {text:"Da habe ich unterschiedliche Angaben. Welche Schule besucht "+known.name+" jetzt?",gap};
        if (known) return {text:known.fact.value+".",schoolMember:known.memberId};
      }
      return gap ? {text,gap} : {text};
    }
    case "lookup": {
      if (command.includeTopic && current.topics?.some(t => key(t.name) === key(command.topic)))
        return topicTurn(current.topics,{kind:"resume",name:command.topic},now);
      // Only local matching. Never include a stored note in the model prompt.
      const words = (value: string) => value.normalize("NFC").toLocaleLowerCase("de")
        .match(/[\p{L}\p{N}]+/gu) ?? [];
      const terms = words(command.topic).filter(word => !["der", "die", "das", "den", "dem", "unser", "unsere", "meine"].includes(word));
      const hits = terms.length ? notes.filter(note => {
        const tokens = new Set(words(note));
        return terms.every(term => tokens.has(term));
      }) : [];
      if (!hits.length) {
        const profile = graph?.members.filter(m => key(m.name) === key(command.topic));
        if (profile?.length === 1)
          return { text:"Zu " + profile[0].name + " finde ich in deinen Notizen nichts. Was möchtest du wissen?" };
        return {text: /^[\p{L}\p{M}-]{2,32}$/u.test(command.topic)
          ? "Unter „" + command.topic + "“ finde ich in deinen Notizen nichts."
          : "In deinen Notizen steht dazu noch nichts."};
      }
      return { text: hits.length === 1 ? "In euren gemeinsamen Notizen steht\n" + displayNote(hits[0])
        : "Das habe ich mir dazu gemerkt\n• " + hits.map(displayNote).join("\n• ") };
    }
    case "shopping": {
      const result = editShopping(current.shopping ?? [], command);
      return result.updated ? { text: result.text, next: { ...current, shopping: result.updated } } : { text: result.text };
    }
    case "show": {
      const items = notes.map(displayNote);
      if (copy) {
        // Only what the family wrote. The rest of this list is German product text.
        if (graph) items.push(...decisionsAt(current,graph,now).map(v=>v.name+" · "+v.statement),
          ...graph.members.flatMap(m=>currentDetails(current.details ?? [],graph,m.name,now).map(d=>m.name+" · "+d.value)));
        let text = copy.title;
        for (const item of items) {
          if (text.length + item.length > 3500) { text += "\n\n" + copy.more; break; }
          text += "\n• " + item;
        }
        return { text: items.length ? text : copy.empty };
      }
      if (graph) items.push(...decisionsAt(current,graph,now).map(v=>v.name+" · "+v.statement));
      if (current.details?.length && graph) items.push(...showDetails(current.details,graph,now));
      if (current.learning?.length) items.push("Mit „Automatisches Lernen“ siehst du deine Freigaben und was ich gelernt habe.");
      if (current.topics?.length) items.push("Gespeicherte Themen ("+current.topics.length+"). Frag mich „Meine Themen“.");
      if (current.planHints) items.push("Offene Punkte bei Rückfragen zu morgigen Plänen. Mit „Planhinweise aus“ stoppen.");
      if (current.advisor && !current.advisor.suspended) items.push("Zusätzliche KI-Hinweise sind aktiv. Du kannst die Einstellungen dafür abfragen oder die Hinweise abschalten.");
      if (current.initiative) items.push("Hinweise bei neuen Aufgaben. Mit „Mitdenken aus“ stoppen.");
      if (current.tone) items.push(current.tone==="direct"?"Direkter Ton":"Lockerer Ton");
      if (short !== undefined) items.push(short ? "Kurze Bestätigungen" : "Normale Bestätigungen");
      if (emojis !== undefined) items.push(emojis ? "Mit Emojis" : "Ohne Emojis");
      if (!items.length) return { text:"Ich habe mir noch nichts gemerkt." };
      const pages = [""];
      for (const item of items) {
        const line = "\n• " + item;
        if (pages[pages.length-1].length + line.length > 3500) pages.push("");
        pages[pages.length-1] += line;
      }
      const page = "page" in command ? command.page ?? 1 : 1;
      if (page > pages.length) return {text:"Die Liste endet auf Seite " + pages.length + "."};
      const next = page < pages.length ? "\n\nWeiter mit „Notizen Seite " + (page+1) + "“." : "";
      return { text:"Das habe ich mir gemerkt" + (pages.length > 1 ? " (" + page + "/" + pages.length + ")" : "") +
        pages[page-1] + next + "\n\nMit „Vergiss“ und dem genauen Text löschst du eine Notiz. Mit „Vergiss alles“ wählst du zuerst, welche Notizen du löschen möchtest." };
    }
    case "clear": return { text: "Wähle zuerst aus, welche Notizen du löschen möchtest. Es wurde nichts gelöscht." };
    case "clearFamilyNotes": return { text: "Die gemeinsamen Notizen sind gelöscht.", next: { ...current, notes: [] } };
    case "planHints": return {text:command.enabled?
      "Wenn du direkt zu einem Plan für morgen nachfragst, sage ich dir auch, was noch offen ist. Mit „Planhinweise aus“ stoppst du das.":
      "Ich lasse die Zusatzhinweise zu Plänen weg.", next:{...current,planHints:command.enabled}};
    case "initiative": return {text:command.enabled?
      "Bei neuen Aufgaben mit Uhrzeit achte ich auf andere Aufgaben, Routinen und freigegebene Termine. Der Hinweis steht direkt beim Vorschlag. Im aktiven Morgenbriefing erinnere ich an offene Aufgaben von gestern. Zusätzliche KI-Hinweise brauchen eine eigene Freigabe. Mit „Mitdenken aus“ stoppst du das.":
      "Ich lasse die Hinweise bei neuen Aufgaben und die zusätzlichen Tipps im Morgenbriefing weg. Deine Erinnerungen und Tageschecks bleiben bestehen.",
      next:{...current,initiative:command.enabled, ...(!command.enabled && current.advisor && {
        advisor: { ...current.advisor, suspended: true },
      })}};
    case "tone": return {text:command.tone==="direct"?"Ich komme direkt zum Punkt.":command.tone==="warm"?"Klar, machen wir’s ein bisschen lockerer.":"Ich antworte wieder wie gewohnt.",
      next:{...current,tone:command.tone}};
    case "length": return { text: command.short ? "Klar, ich halte Bestätigungen kurz." : "Klar, ich bestätige wieder wie gewohnt.",
      next: { ...current, short: command.short } };
    case "style": return { text: command.emojis ? "Gerne, ab und zu mit Emoji." : "Alles klar, ich lasse Emojis weg.",
      next: { ...current, emojis: command.emojis } };
  }
  const note = command.note;
  const normalize=noteKey;
  const keep = notes.filter(n => normalize(n) !== normalize(note));
  if (command.kind === "remove") {
    if (keep.length === notes.length) return { text: "Ich finde diese Notiz nicht. Frag mich „Was hast du dir gemerkt?“" };
    return { text: "Die Notiz ist gelöscht.", next: { ...current, notes: keep } };
  }
  if (!normalize(note) || note.length > 160 || /[\p{Cc}\p{Cf}]|passwort|kennwort|\bpin\b|token|geheim|code|(?!(?:19|20)\d{2}\b)\d{4,}|api[- ]?key/iu.test(note))
    return { text: "Bitte schick eine kurze Notiz ohne Zugangsdaten oder Codes mit höchstens 160 Zeichen." };
  if (command.kind === "replace") {
    const matches = notes.filter(n => normalize(n) === normalize(command.previous));
    if (matches.length !== 1) return { text: "Ich finde die bisherige Notiz nicht eindeutig. Frag mich „Was hast du dir gemerkt?“" };
    if (keep.length !== notes.length) return { text: "Die neue Notiz gibt es schon. Ich habe nichts geändert." };
    return { text: "Ich habe die Notiz geändert.", next: { ...current, notes: notes.map(n => n === matches[0] ? note : n) } };
  }
  if (keep.length !== notes.length) return { text: "Das habe ich mir schon gemerkt." };
  if (notes.length >= maxNotes) return { text: `Ich habe schon ${maxNotes} Notizen. Welche soll ich vergessen?` };
  return { text: "Hab ich mir gemerkt. Deine Familie kann die Notiz sehen. Mit „Privat: …“ speicherst du nur für dich.",
    next: { ...current, notes: [...notes, note] } };
}
