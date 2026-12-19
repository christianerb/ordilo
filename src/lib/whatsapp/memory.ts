import {hasLocalHit,scopedLocalEvidence,scopedPlans,searchPlans,type PrivateQuery} from "@/lib/agent/plan-search";
import { plansAt } from "@/lib/agent/plan-history";
import { activeDetails, currentDetails } from "@/lib/agent/personal-details";
import {days,readDetail,explainRecall,type DetailRead} from "@/lib/agent/recall";
import { additionalEvidence } from "./family-evidence";
import { resolveReference, type FamilyReference } from "@/lib/agent/family-reference";
import { summarizeFamily, type FamilySummary } from "@/lib/agent/family-summary";
import type { z } from "zod";
import { resolveSubject, type familyPath } from "@/lib/agent/family-path";
import { resolveFollowUp } from "@/lib/agent/family-intent";
import { key as normalize } from "@/lib/agent/family-graph";
import { focusFor, validContinuation, type Focus } from "@/lib/agent/family-focus";
import { loadFamily } from "./family";
import { aboutPerson, familyFacts } from "@/lib/agent/family-context";
import "server-only";
import { routinesForDay } from "@/lib/agent/briefing";
import { publicProfile } from "@/lib/agent/conversation";
import { knownHamburg } from "@/lib/agent/school-holidays";
import { editMemory, memorySchema, type MemoryCommand, type Memory } from "@/lib/agent/memory";
import type { createClient } from "@/lib/supabase/admin";
import { open, seal, type Config } from "./config";
import type { Reply } from "./messages";

type Client = ReturnType<typeof createClient>;
type Job = { id: number; lease: string; binding: string; event_key: string };
type Auth = { actor: string; family: string; scopes: string[] };

export function memoryKey(binding:string, auth:Auth) {
  return "memory:" + JSON.stringify([binding,auth.actor,auth.family,[...auth.scopes].sort()]);
}

export function memoryStore(client: Client, config: Config, job: Job, auth: Auth) {
  const lease = { job: job.id, claim: job.lease };
  const key = memoryKey(job.binding,auth);
  async function load() {
    const { data, error } = await client.rpc("wa_memory_read", lease);
    if (error || !data) throw new Error("Memory unavailable");
    return data;
  }
  function decode(sealed: string | null): Memory {
    return sealed === null ? { version: 1, notes: [] } : memorySchema.parse(open(config, key, sealed));
  }
  async function preferences() {
    if (!auth.scopes.includes("tasks.read")) return {};
    try {
      const { short, emojis, tone } = decode((await load()).sealed);
      return { short, emojis, tone };
    } catch { return {}; }
  }
  async function about(name: string, to: string) {
    const { sealed, revision } = await load();
    const memory = decode(sealed);
    const family = await loadFamily(client,config,job.binding,to,auth);
    const command = aboutPerson(name, memory.notes, family?.graph);
    if (!command) return;
    const result = editMemory(memory, command, new Date(), family?.graph);
    return { private: true, text: result.text.length > 3900 ? "Welche Angabe suchst du genau?" : result.text,
      refs: family ? focusFor(command,memory.notes,family,revision ?? null,result.schoolMember) : undefined,
      familyRevision: family?.revision, conversational: true, memoryRevision: revision ?? undefined };
  }
  async function hasSubject(name: string, to: string) {
    const { sealed } = await load();
    const family = await loadFamily(client,config,job.binding,to,auth);
    return !!aboutPerson(normalize(name),decode(sealed).notes,family?.graph);
  }
  async function hasProfile(name: string, to: string) {
    await load();
    const family = await loadFamily(client,config,job.binding,to,auth);
    return family?.graph.members.some(m => normalize(m.name) === normalize(name));
  }
  async function reference(query: FamilyReference, current: string, to: string, focus?: Focus): Promise<Reply> {
    const { sealed, revision } = await load();
    const family = await loadFamily(client,config,job.binding,to,auth);
    const memory = decode(sealed);
    const command = family && resolveReference(query,current,family,memory.notes,revision ?? null,focus);
    if (!command || !family) return { private: true, text: "Wen genau meinst du und welche Angabe brauchst du?" };
    const result = editMemory(memory,command,new Date(),family.graph);
    return { private: true, conversational: true, text: result.text.length > 3900 ? "Welche Angabe suchst du?" : result.text,
      refs: focusFor(command,memory.notes,family,revision ?? null,result.schoolMember),
      familyRevision: family.revision, memoryRevision: revision ?? undefined };
  }
  async function recall(query:DetailRead|undefined,current:string,to:string,focus?:Focus):Promise<Reply> {
    const {sealed,revision}=await load();
    const family=await loadFamily(client,config,job.binding,to,auth);
    if (!family || !revision) return {private:true,text:"Ich kann die Angabe gerade nicht zuordnen."};
    const memory=decode(sealed);
    const now=new Date();
    const result=query && readDetail(query,current,family,memory,revision,now,focus);
    if (!result && query?.suggest) {
      const fallback={de:"Wie wär’s mit einem Spaziergang ohne festes Ziel?",en:"How about a walk with no particular destination?",es:"¿Qué tal un paseo sin rumbo?",it:"Che ne dici di una passeggiata senza meta?",other:""};
      return {private:true,conversational:true,text:fallback[query.language??"de"]};
    }
    const origin=!query && focus && explainRecall(focus,current,family,memory,revision,now);
    const refs=result ? {suggestedPastime:query?.suggest ? true as const : undefined,visible:[],more:false,filter:{match:null,from:null,through:null},
      familyFocus:{person:result.person,day:result.day,activity:result.activity,graph:family.revision,memory:revision,evidence:result.evidence}} : undefined;
    return {private:true,conversational:true,familyRevision:family.revision,memoryRevision:revision,refs,
      text:result?.text || origin || (query?"Für wen suchst du die Angabe? Ich finde gerade nichts Eindeutiges."
        :"Ich kann die Herkunft gerade nicht mehr sicher zuordnen.")};
  }
  async function summary(query: FamilySummary, current: string, to: string): Promise<Reply> {
    const { sealed, revision } = await load();
    const family = await loadFamily(client,config,job.binding,to,auth);
    if (!family) return { private: true, text: "Ich kann hier keine Familienprofile lesen." };
    const text = summarizeFamily(query,current,family.graph,decode(sealed).notes);
    return { private: true, conversational: true, text: text.length > 3900 ? "Bitte grenze die Frage ein." : text,
      familyRevision: family.revision, memoryRevision: revision ?? undefined };
  }
  async function path(query: z.infer<typeof familyPath>, current: string, to: string): Promise<Reply> {
    const { sealed, revision } = await load();
    const family = await loadFamily(client,config,job.binding,to,auth);
    const member = family && resolveSubject(family.graph,query,current);
    if (!member || !family) return { private: true, text: "Wen meinst du genau? Nenn mir bitte einen Namen." };
    const memory = decode(sealed);
    const command: MemoryCommand = query.field === "names"
      ? { kind: "family", field: "about", person: member.name }
      : resolveFollowUp(query.field,normalize(member.name));
    const result=query.field==="names" ? {text:member.name+".",schoolMember:undefined}
      : editMemory(memory,command,new Date(),family.graph);
    const text=result.text;
    return { private: true, conversational: true, text: text.length > 3900 ? "Welche Angabe suchst du?" : text,
      refs: focusFor(command,memory.notes,family,revision ?? null,result.schoolMember),
      familyRevision: family.revision, memoryRevision: revision ?? undefined };
  }
  async function handle(command: MemoryCommand, to: string, continuation?: { focus: Focus; current: string }, current = "", offer?:{graph:string;memory:string|null}): Promise<Reply | null> {
    const { sealed, revision } = await load();
    // An explicit reset also works after a key rotation.
    const control = !!offer || command.kind==="planPermission" || command.kind==="everydayPermission" || command.kind==="detail" || command.kind==="show" || command.kind === "learningStatus" || command.kind === "educationPermission";
    const family = control || command.kind === "profiles" || command.kind === "family" || command.kind === "lookup"
      ? await loadFamily(client,config,job.binding,to,auth) : undefined;
    const memory = decode(command.kind === "clear" ? null : sealed);
    if (offer && (family?.revision!==offer.graph || revision!==offer.memory))
      return {private:true,text:"Deine Angaben haben sich geändert. Mit „Gedächtnis einrichten“ kannst du neu wählen."};
    if (offer && command.kind==="learningOff" && (memory.learning?.length || memory.everyday?.length || memory.plans?.length))
      return {private:true,text:"Alles klar, deine bisherigen Freigaben bleiben unverändert."};
    if (continuation && !validContinuation(continuation.focus, continuation.current, family, revision ?? null, memory.notes))
      return { private: true, text: "Wen genau meinst du?" };
    const now = new Date();
    const hidePlans = command.kind === "show" && process.env.ORDILO_AGENT_LEARNING_BINDING !== job.binding;
    const visible = hidePlans ? { ...memory, plans: [] } : memory;
    const plans = command.kind === "show" && family ? plansAt(visible, family.graph, now) : [];
    const result = editMemory(visible, command, now, family?.graph);
    if (plans.length && family && revision) {
      return { private: true, conversational: true, learnedPlan: true,
        familyRevision: family.revision, memoryRevision: revision,
        expires: new Date(Math.min(...plans.map(p => Date.parse(p.expires)))).toISOString(),
        text: result.text.length > 3900 ? "Nach welchem Plan suchst du?" : result.text };
    }
    if (plans.length) throw Error("Missing memory revision");
    if (family && result.gap && current) {
      const evidence = await additionalEvidence(client,config,job,auth,to,current,result.gap,command.kind==="family" && !command.relation ? {memory,graph:family.graph} : undefined).catch(() => undefined);
      if (evidence?.routine) {
        const refs=focusFor(command,memory.notes,family,revision??null);
        if (refs?.familyFocus) {
          refs.familyFocus.gap=false;
          refs.familyFocus.evidence=evidence.routine.evidence;
          return {private:true,conversational:true,familyRevision:family.revision,memoryRevision:revision??undefined,
            text:evidence.routine.text,refs};
        }
      }
      if (evidence?.document) return evidence.document;
      if (evidence?.occupancy) return { private:true, conversational:true, calendarRead:true,
        familyRevision:family.revision, memoryRevision:revision ?? undefined,
        refs:focusFor(command,memory.notes,family,revision ?? null,result.schoolMember),
        text:result.text + " " + evidence.occupancy };
    }
    if (family && result.next === undefined) return { private: true, text: result.text.length > 3900 ? "Das sind viele Angaben. Nach wem suchst du?" : result.text,
      refs: focusFor(command,memory.notes,family,revision ?? null,result.schoolMember),
      familyRevision: family.revision, conversational: true, memoryRevision: revision ?? undefined };
    const response = { private: true, text: offer && command.kind==="learningOff"
      ? "Alles klar, dann bleibt das automatische Lernen aus." : result.text };
    if (result.next === undefined) return { ...response, memoryRevision: revision ?? undefined };
    const encrypted = result.next ? seal(config, key, memorySchema.parse(result.next)) : null;
    // The database limit applies to base64 ciphertext, not character count.
    if (encrypted && encrypted.length > 8192) {
      return { private: true, text: "Der Platz für deine Notizen ist voll. Kürze eine Notiz oder lösche eine mit „Vergiss“." };
    }
    const { data, error } = await client.rpc("wa_memory_save", {
      ...lease, expected: revision, sealed_value: encrypted,
      content: seal(config, "outbox:" + job.event_key, { ...response, to }),
    });
    if (error || !data) throw new Error("Memory checkpoint failed");
    return null;
  }
  async function hamburg() {
    try { return knownHamburg(decode((await load()).sealed).notes); }
    catch { return false; }
  }
  async function retrieve(query:PrivateQuery,text:string,to:string,expected:string|null,turn?:{
    previous?:string;focus?:{event:string;memory:string;graph:string};hints:boolean
  }):Promise<Reply> {
    const {sealed,revision}=await load();
    if (!expected || revision!==expected) return {private:true,text:"Da hat sich gerade etwas geändert. Frag mich bitte noch mal."};
    const memory=decode(sealed);
    const enabled = process.env.ORDILO_AGENT_LEARNING_BINDING === job.binding;
    const family = await loadFamily(client,config,job.binding,to,auth);
    const local = family ? scopedLocalEvidence(memory, family.graph, text, query) : [];
    const base={private:true,conversational:true,memoryRevision:expected};
    if (local.length && family) return {...base,familyRevision:family.revision,text:local.length===1?"„"+local[0]+"“":"Welche der Absprachen meinst du genau?"};
    if (enabled && family) {
      const plans=scopedPlans(memory,family.graph,text,query,new Date());
      // Only a reference survives the turn. Re-authorize its evidence before resolving pronouns.
      const prior=turn?.focus;
      const focus=prior ? prior.graph===family.revision && prior.memory===revision ? prior.event : undefined : turn?.previous;
      const hit=await searchPlans(auth.actor,text,plans,publicProfile(memory),
        turn?.hints && memory.planHints && !query.history ? turn.previous : undefined,
        query.history ? undefined : focus);
      if (hit && Date.parse(hit.expires)>Date.now()) return {...base,familyRevision:family.revision,expires:hit.expires,learnedPlan:true,
        refs:query.history ? undefined : {visible:[],more:false,filter:{match:null,from:null,through:null},
          planFocus:{event:hit.event,memory:expected,graph:family.revision}},
        watch:hit.watch,text:hit.text};
    }
    return {...base,text:query.anchor && text.includes(query.anchor) && query.anchor.length<=60 &&
      /^[\p{L}\p{M} -]+$/u.test(query.anchor)
      ? "Zu „"+query.anchor+"“ finde ich keine eindeutige Absprache."
      : "Ich bin nicht sicher, worauf du dich beziehst. Gib mir kurz ein Stichwort."};
  }
  async function profile(current?:string) {
    if (!auth.scopes.includes("tasks.read")) throw Error("Profile unavailable");
    const { sealed, revision } = await load();
    const memory = decode(sealed);
    return {activePlanEvents:process.env.ORDILO_AGENT_LEARNING_BINDING===job.binding ?
      memory.plans?.flatMap(g=>g.versions.filter(v=>!v.ended && Date.parse(v.expires)>Date.now()).map(v=>v.event)) : undefined,
      hasPastime:activeDetails(memory.details??[],new Date()).some(d=>d.kind==="hobby" && d.relationship==="self" && Date.parse(d.observed)<=Date.now()),
      allowRecall:(!!current && hasLocalHit(memory,current)) || (!!current && process.env.ORDILO_AGENT_LEARNING_BINDING===job.binding && !!memory.plans?.some(g=>g.versions.length)),hasDetails:!!memory.details?.length, privateNames: familyFacts(memory.notes).map(f => f.person), preferences: publicProfile(memory), revision: revision ?? null };
  }
  async function planningRoutines(day:string,to:string,revision:string) {
    const current=await load();
    if (current.revision!==revision) return;
    const memory=decode(current.sealed);
    if (!memory.initiative || !memory.details?.some(d=>d.kind==="routine")) return;
    const family=await loadFamily(client,config,job.binding,to,auth);
    if (!family) return;
    const weekday=new Date(day).getUTCDay()||7;
    const now=new Date();
    const items=family.graph.members.flatMap(m=>currentDetails(memory.details??[],family.graph,m.name,now))
      .filter(d=>d.kind==="routine" && days(d.value).size===1 && days(d.value).has(weekday))
      .map(d=>d.value);
    return {items,revision:family.revision};
  }
  async function routines(day: string) {
    if (!auth.scopes.includes("tasks.read")) throw Error("Profile unavailable");
    const { sealed, revision } = await load();
    const {notes,short,emojis,tone,initiative}=decode(sealed);
    return { items:routinesForDay(notes,day),initiative,preferences:{short,emojis,tone},revision:revision??undefined };
  }
  return { retrieve, planningRoutines, recall, reference, hasSubject, hasProfile, summary, path, about, preferences, handle, hamburg, profile, routines };
}
