import { attributeNotes, noteDisplay } from "@/lib/family-memory/note-sources";
import { buttonDecision, deliveryKey, statusText, transferButton, drainPartnerNotices, nextRequest, removeButton, requestButtons } from "./partner";
import { askedOn, noticeParties, requestLine, visibleRequests } from "@/lib/agent/family-requests";
import { currentHandoff, eventLabel, handoffStale, inspectHandoff } from "./agenda-handoff";
import { searchTerms } from "@/lib/family-memory/semantic";
import { maxFamilyCipher } from "@/lib/family-memory/limits";
import {hasLocalHit,scopedLocalEvidence,scopedPlans,searchPlans,type PrivateQuery} from "@/lib/agent/plan-search";
import { decisionsAt, plansAt } from "@/lib/agent/plan-history";
import { currentDetails, preferenceCategory } from "@/lib/agent/personal-details";
import {days,readDetail,routineEvidence,explainRecall,type DetailRead} from "@/lib/agent/recall";
import { additionalEvidence } from "./family-evidence";
import { resolveReference, type FamilyReference } from "@/lib/agent/family-reference";
import { summarizeFamily, type FamilySummary } from "@/lib/agent/family-summary";
import type { z } from "zod";
import { resolveSubject, type familyPath } from "@/lib/agent/family-path";
import { resolveFollowUp } from "@/lib/agent/family-intent";
import { key as normalize } from "@/lib/agent/family-graph";
import { unresolvedSubject, focusFor, validContinuation, type Focus } from "@/lib/agent/family-focus";
import { loadFamily } from "./family";
import { familyFacts } from "@/lib/agent/family-context";
import "server-only";
import { birthdaysOnDay, routinesForDay, type BriefingBirthday, type BriefingPlan } from "@/lib/agent/briefing";
import { learningFeatureEnabled } from "@/lib/agent/capabilities";
import { publicProfile, remember } from "@/lib/agent/conversation";
import { activeEpisodes } from "@/lib/agent/episodes";
import {
  compactMemory,
  editMemory,
  hasSharedMemoryData,
  noteExists,
  memorySchema,
  mergeMemory,
  personalMemorySchema,
  sharedFamilyMemorySchema,
  splitMemory,
  type ListCopy,
  type Memory,
  type MemoryCommand,
  type PersonalMemory,
} from "@/lib/agent/memory";
import type { createClient } from "@/lib/supabase/admin";
import { formatFamilyMemoryForPrompt } from "@/lib/family-memory/store";
import { open, seal, type Config } from "./config";
import type { Reply } from "./messages";

type Client = ReturnType<typeof createClient>;
type Job = { id: number; lease: string; binding: string; event_key: string };
type Auth = { actor: string; family: string; scopes: string[] };

export function memoryKey(binding:string, auth:Auth) {
  return "memory:" + JSON.stringify([binding,auth.actor,auth.family,[...auth.scopes].sort()]);
}

export function familyMemoryKey(familyId: string) {
  return "family_memory:" + familyId;
}

export function familyMemoryCipherConfig(config: Pick<Config, "key">): Pick<Config, "key"> {
  const override = process.env.FAMILY_MEMORY_KEY?.trim();
  return override && /^[a-f0-9]{64}$/i.test(override) ? { key: override } : config;
}

export function decodePersonalBlob(config: Pick<Config, "key">, key: string, sealed: string | null): PersonalMemory | Memory | null {
  if (sealed === null) return null;
  const raw = open(config, key, sealed);
  const personal = personalMemorySchema.safeParse(raw);
  if (personal.success) return personal.data;
  return memorySchema.parse(raw);
}

export function decodeMergedMemory(
  config: Pick<Config, "key">,
  personalKey: string,
  familyId: string,
  row: { sealed: string | null; family_sealed?: string | null },
): Memory {
  const personal = decodePersonalBlob(config, personalKey, row.sealed);
  const famCfg = familyMemoryCipherConfig(config);
  const shared = row.family_sealed
    ? sharedFamilyMemorySchema.parse(open(famCfg, familyMemoryKey(familyId), row.family_sealed))
    : null;
  return mergeMemory(personal, shared);
}

// A reply in the speaker's language and the state their tap refers to.
export type ReplyCopy = { text?: string; full?: string; stale?: string; list?: ListCopy;
  expected?: { memory: string | null; family: string | null } };

export function memoryStore(client: Client, config: Config, job: Job, auth: Auth) {
  const lease = { job: job.id, claim: job.lease };
  const key = memoryKey(job.binding,auth);
  const famKey = familyMemoryKey(auth.family);
  function contextRev(row: { revision?: string | null; context_revision?: string | null }): string | null {
    return row.context_revision !== undefined ? (row.context_revision ?? null) : (row.revision ?? null);
  }
  function snapshot(row: { revision?: string | null; context_revision?: string | null; family_revision?: string | null }) {
    return {
      memoryRevision: row.revision ?? undefined,
      contextRevision: contextRev(row) ?? undefined,
      familyMemoryRevision: row.family_revision ?? undefined,
    };
  }
  function fitText(value: string) {
    return value.length > 3900 ? value.slice(0, 3850).trimEnd() + "\n… (gekürzt)" : value;
  }
  function sealFitting(value: Memory, now: Date) {
    // Expired entries leave with any change, as the privacy page promises.
    const candidates = [compactMemory(value, now, false), compactMemory(value, now, true), value];
    for (const candidate of candidates) {
      const cipher = seal(config, key, memorySchema.parse(candidate));
      if (cipher.length <= 8192) return cipher;
    }
    return null;
  }
  function sealSplitFitting(value: Memory, now: Date): { personalCipher: string; familyCipher: string | null } | null {
    // Expired entries leave with any change, as the privacy page promises.
    const candidates = [compactMemory(value, now, false), compactMemory(value, now, true), value];
    for (const candidate of candidates) {
      const { personal, shared } = splitMemory(memorySchema.parse(candidate));
      const personalCipher = seal(config, key, personalMemorySchema.parse(personal));
      const familyCipher = hasSharedMemoryData(shared)
        ? seal(familyMemoryCipherConfig(config), famKey, sharedFamilyMemorySchema.parse(shared))
        : null;
      if (personalCipher.length <= 8192 && (!familyCipher || familyCipher.length <= maxFamilyCipher)) {
        return { personalCipher, familyCipher };
      }
    }
    return null;
  }
  async function load() {
    const { data, error } = await client.rpc("wa_memory_read", lease);
    if (error || !data) throw new Error("Memory unavailable");
    return data;
  }
  function decode(row: Awaited<ReturnType<typeof load>>): Memory {
    const memory = decodeMergedMemory(config, key, auth.family, row);
    return row.learning_pending ? { ...memory, plans: [] } : memory;
  }
  async function preferences() {
    if (!auth.scopes.includes("tasks.read")) return {};
    try {
      const { short, emojis, tone } = decode(await load());
      return { short, emojis, tone };
    } catch { return {}; }
  }
  async function reference(query: FamilyReference, current: string, to: string, focus?: Focus): Promise<Reply> {
    const row = await load();
    const ctxRev = contextRev(row);
    const family = await loadFamily(client,config,job.binding,to,auth);
    const memory = decode(row);
    const command = family && resolveReference(query,current,family,memory.notes,ctxRev,focus);
    if (!command || !family) return { private: true, unresolvedSubject:true, text: "Wen genau meinst du und welche Angabe brauchst du?" };
    const now = new Date();
    const result = editMemory(memory,command,now,family.graph);
    const refs = focusFor(command,memory.notes,family,ctxRev,result.schoolMember);
    const routine = result.gap && routineEvidence(result.gap,family.graph,memory,now);
    if (routine && refs?.familyFocus) {
      refs.familyFocus.gap = false;
      refs.familyFocus.evidence = routine.evidence;
    }
    const answer = routine?.text ?? result.text;
    return { private: true, conversational: true, text: answer.length > 3900 ? "Welche Angabe suchst du?" : answer,
      refs,
      familyRevision: family.revision, ...snapshot(row) };
  }
  async function recall(query:DetailRead|undefined,current:string,to:string,focus?:Focus):Promise<Reply> {
    const row=await load();
    const {revision}=row;
    const ctxRev=contextRev(row);
    const family=await loadFamily(client,config,job.binding,to,auth);
    if (!family || (!revision && !row.family_revision)) return {private:true,text:"Ich kann die Angabe gerade nicht zuordnen."};
    const memory=decode(row);
    const now=new Date();
    const result=query && readDetail(query,current,family,memory,ctxRev??revision,now,focus);
    if (!result && query?.suggest) {
      const idea = query.alternative?.trim();
      const safe = idea && idea.length <= 180 && !/[\p{Cc}\p{Cf}[\]<>]|https?:|www\./iu.test(idea);
      return {private:true,personalLookup:true,conversational:true,...snapshot(row),
        text:safe ? idea : "Wie wär’s mit einem Spaziergang ohne festes Ziel?"};
    }
    const origin=!query && focus && explainRecall(focus,current,family,memory,ctxRev??revision,now);
    const refs=result ? {suggestedPastime:query?.suggest ? true as const : undefined,visible:[],more:false,filter:{match:null,from:null,through:null},
      familyFocus:{person:result.person,day:result.day,activity:result.activity,graph:family.revision,memory:ctxRev,evidence:result.evidence}} : undefined;
    return {private:true,personalLookup:true,conversational:true,familyRevision:family.revision,...snapshot(row),refs,
      text:result?.text || origin || (query?.relative==="self" && query.field==="hobby" ? "Zu deinem Hobby weiß ich gerade nichts Aktuelles. Was machst du gern?"
        :query?.field==="preference" && preferenceCategory(current) ? "Zu dieser Vorliebe weiß ich noch nichts Eindeutiges. Was mag die Person am liebsten?"
        :query?"Für wen suchst du die Angabe? Ich finde gerade nichts Eindeutiges."
        :"Ich kann die Herkunft gerade nicht mehr sicher zuordnen.")};
  }
  function birthdayRefs(): Reply["refs"] {
    return { birthdayTopic: true, visible: [], more: false, filter: { match: null, from: null, through: null } };
  }

  async function summary(query: FamilySummary, current: string, to: string, now: Date): Promise<Reply> {
    const row = await load();
    const family = await loadFamily(client,config,job.binding,to,auth);
    if (!family) return { private: true, text: "Ich kann hier keine Familienprofile lesen." };
    const notes = decode(row).notes;
    let refs: ReturnType<typeof focusFor>;
    const text = summarizeFamily(query,current,family.graph,notes, (name, routine) => {
      refs = focusFor({ kind: "family", field: routine ? "routine" : "about", person: name, ...routine },notes,family,contextRev(row));
    }, now);
    const birthdayTopic = ["nextBirthdayFrom","nextBirthday","nextBirthdayWithAge","listBirthdays","birthdaysInMonth","missingBirthdays","lastBirthdayInYear"].includes(query.query.operation);
    return { private: true, conversational: true, refs: birthdayTopic ? birthdayRefs() : refs, text: text.length > 3900 ? "Bitte grenze die Frage ein." : text,
      familyRevision: family.revision, ...snapshot(row) };
  }
  async function path(query: z.infer<typeof familyPath>, current: string, to: string): Promise<Reply> {
    const row = await load();
    const ctxRev = contextRev(row);
    const family = await loadFamily(client,config,job.binding,to,auth);
    const member = family && resolveSubject(family.graph,query,current);
    if (!member || !family) return { private: true, unresolvedSubject:true, text: "Wen meinst du genau? Nenn mir bitte einen Namen." };
    const memory = decode(row);
    const command: MemoryCommand = query.field === "names"
      ? { kind: "family", field: "about", person: member.name }
      : resolveFollowUp(query.field,normalize(member.name),query.selectors);
    const result=query.field==="names" ? {text:member.name+".",schoolMember:undefined}
      : editMemory(memory,command,new Date(),family.graph);
    const text=result.text;
    return { private: true, conversational: true, text: text.length > 3900 ? "Welche Angabe suchst du?" : text,
      refs: focusFor(command,memory.notes,family,ctxRev,result.schoolMember),
      familyRevision: family.revision, ...snapshot(row) };
  }
  async function handle(command: MemoryCommand | { kind: "familyRequest"; action: "button"; button: string }, to: string, continuation?: { focus: Focus; current: string }, current = "", offer?:{graph:string;memory:string|null}, ui?: ReplyCopy): Promise<Reply | null> {
    const row = await load();
    const { revision } = row;
    if (ui?.expected && ((revision ?? null) !== ui.expected.memory || (row.family_revision ?? null) !== ui.expected.family))
      return { private: true, personalLookup: true, text: ui.stale! };
    if (command.kind === "familyRequest" && command.action === "ask" && !auth.scopes.includes("tasks.propose"))
      return { private: true, text: "Zum Fragen brauche ich deine Schreibfreigabe. Ich habe niemanden benachrichtigt." };
    if (command.kind === "familyRequest" && row.family_revision === undefined)
      return { private: true, text: "Die gemeinsame Ablage ist noch nicht verfügbar." };
    const ctxRev = contextRev(row);
    // A broad request never constitutes a write. Only a scoped signed preview
    // may clear notes, and neither branch resets the other storage classes.
    if (command.kind === "clear") return { private: true, text: "Bitte wähle im verbundenen Chat aus, welche Notizen du löschen möchtest. Es wurde nichts gelöscht." };
    if ((command.kind === "clearFamilyNotes" || (command.kind === "privateNotes" && command.action === "clear")) &&
        (!ui?.expected || !auth.scopes.includes("tasks.propose") || row.family_revision === undefined))
      return { private: true, text: "Bitte bestätige die aktuelle Vorschau. Ich habe nichts gelöscht." };
    const control = !!offer || command.kind === "familyRequest" || command.kind==="planPermission" || command.kind==="everydayPermission" || command.kind==="detail" || command.kind==="show" || command.kind === "learningStatus" || command.kind === "educationPermission";
    const family = control || command.kind === "profiles" || command.kind === "family" || command.kind === "lookup"
      ? await loadFamily(client,config,job.binding,to,auth) : undefined;
    if (command.kind === "shopping" && row.family_revision === undefined)
      return { private: true, text: "Die gemeinsame Einkaufsliste ist noch nicht verfügbar." };
    // Never persist the filtered read view when editing unrelated preferences.
    const memory: Memory = command.kind === "show" ? decode(row) : decodeMergedMemory(config, key, auth.family, row);
    if (offer && (family?.revision!==offer.graph || revision!==offer.memory))
      return {private:true,text:"Deine Angaben haben sich geändert. Mit „Gedächtnis einrichten“ kannst du neu wählen."};
    if (offer && command.kind==="learningOff" && (memory.learning?.length || memory.everyday?.length || memory.plans?.length))
      return {private:true,text:"Alles klar, deine bisherigen Freigaben bleiben unverändert."};
    if (continuation && !validContinuation(continuation.focus, continuation.current, family, ctxRev, memory.notes))
      return { private: true, unresolvedSubject:true, text: "Wen genau meinst du?" };
    const signedDecision = command.kind === "familyRequest" && command.action === "button";
    let selected: string | undefined;
    if (command.kind === "familyRequest" && command.action === "button") {
      const button = command.button;
      selected = family && visibleRequests(memory, family.graph, new Date()).find(r =>
        nextRequest(config, job.binding, row.family_revision ?? null, r.id).id === button)?.id;
      const decision = selected ? { kind: "familyRequest", action: "list" } as const : buttonDecision(config, job.binding, memory, auth.actor, command.button);
      if (!decision) return { private: true, text: "Diese Anfrage ist nicht mehr offen." };
      command = decision;
    }
    if (command.kind === "familyRequest" && command.action === "decide" && !auth.scopes.includes("tasks.propose"))
      return { private: true, text: "Für Änderungen an einer Anfrage fehlt deine Schreibfreigabe." };
    const now = new Date();
    let appointment: Awaited<ReturnType<typeof currentHandoff>>;
    if (family && command.kind === "familyRequest" && command.action === "decide" &&
        (command.op === "übernehmen" || command.op === "confirmHandoff")) {
      const decision = command;
      const item = visibleRequests(memory, family.graph, now).find(r =>
        r.id === decision.id && r.to.actor === auth.actor && !r.answer && !r.withdrawn);
      const stopped = { private: true, text: handoffStale };
      if (item?.handoff) {
        if (!signedDecision) return stopped;
        appointment = await currentHandoff(client, config, job.binding, to, auth, item.handoff);
        if (!appointment) return stopped;
        if (command.op !== "confirmHandoff") {
          const until = now.getTime() + 600000;
          return { private: true, conversational: true, personalLookup: true, calendarRead: true, calendarWrite: true,
            familyRevision: family.revision, ...snapshot(row), expires: new Date(until).toISOString(),
            text: "Möchtest du die Zuständigkeit für „" + eventLabel(appointment) +
              "“ übernehmen? Erst mit deiner Bestätigung wirst du im Familienkalender eingetragen.",
            buttons: [transferButton(config, job.binding, item, until), requestButtons(config, job.binding, item)[1]] };
        }
      } else if (item) {
        // A newly scheduled appointment must not turn a plain question into a
        // calendar write, nor leave an unacknowledged second responsibility.
        const candidate = await inspectHandoff(client, config, job.binding, to, auth, family.graph,
          item.text, item.to.member, item.created);
        if (candidate) return stopped;
      }
    }
    const learningDisabled = !learningFeatureEnabled(job.binding);
    const visible = command.kind === "show" && learningDisabled
      ? { ...memory, plans: [] }
      : command.kind === "learningStatus" && learningDisabled
        ? { ...memory, learningOff: true, learning: [], everyday: [], plans: [] }
        : memory;
    const plans = command.kind === "show" && family ? decisionsAt(visible, family.graph, now) : [];
    const result = editMemory(visible, command, now, family?.graph, ui?.list, noteDisplay(visible, family?.graph));
    if (plans.length && family && (revision || row.family_revision)) {
      return { private: true, conversational: true, learnedPlan: true,
        familyRevision: family.revision, memoryRevision: revision ?? undefined,
        familyMemoryRevision: row.family_revision ?? undefined,
        expires: new Date(Math.min(...plans.map(p => Date.parse(p.expires)))).toISOString(),
        text: fitText(result.text) };
    }
    if (plans.length) throw Error("Missing memory revision");
    if (family && result.gap && current) {
      const evidence = await additionalEvidence(client,config,job,auth,to,current,result.gap,command.kind==="family" && !command.relation ? {memory,graph:family.graph} : undefined).catch(() => undefined);
      if (evidence?.routine) {
        const refs=focusFor(command,memory.notes,family,ctxRev);
        if (refs?.familyFocus) {
          refs.familyFocus.gap=false;
          refs.familyFocus.evidence=evidence.routine.evidence;
          return {private:true,conversational:true,familyRevision:family.revision,...snapshot(row),
            text:evidence.routine.text,refs};
        }
      }
      if (evidence?.document) return evidence.document;
      if (evidence?.occupancy) return { private:true, conversational:true, calendarRead:true,
        familyRevision:family.revision, ...snapshot(row),
        refs:focusFor(command,memory.notes,family,ctxRev,result.schoolMember),
        text:result.text + " " + evidence.occupancy };
    }
    if (family && command.kind === "familyRequest" && command.action === "list") {
      if (("person" in command && command.person) || ("view" in command && command.view && command.view !== "all"))
        return { private: true, personalLookup: true, text: result.text, familyRevision: family.revision, conversational: true, ...snapshot(row) };
      const rows = visibleRequests(memory, family.graph, now).reverse().sort((a, b) =>
        Date.parse(b.withdrawn?.at ?? b.answered ?? b.created) - Date.parse(a.withdrawn?.at ?? a.answered ?? a.created));
      const first = selected ? rows.find(r => r.id === selected) :
        rows.find(r => r.to.actor === auth.actor && !r.answer) ?? rows[0];
      if (!first) return { private: true, text: result.text, familyRevision: family.revision, conversational: true, ...snapshot(row) };
      const offset = rows.indexOf(first);
      const page = [...rows.slice(offset), ...rows.slice(0, offset)];
      const writable = auth.scopes.includes("tasks.propose");
      const incoming = writable && !first.answer && first.to.actor === auth.actor;
      const removable = writable && !first.withdrawn && (first.from.actor === auth.actor || first.answer === "accepted");
      const sender = family.graph.members.find(m => m.id === first.from.member)?.name.slice(0, 70);
      const prompt = incoming ? (sender ?? "Deine Familie") + " hat dich am " + askedOn(first.created) + ", gefragt. Kannst du „" + first.text + "“ übernehmen?"
        : removable ? (first.answer === "accepted" ? (first.handoff
          ? "Zusage zurückziehen? Der Kalendereintrag bleibt bestehen. Für einen Wechsel muss die zuständige Person die nächste Übergabe anfragen."
          : "Möchtest du die Zusage zurückziehen? Beide sehen die Änderung.")
          : "Möchtest du „" + first.text + "“ entfernen?") : "";
      const sent = page.slice(0, 6).filter(r => noticeParties(r).author.actor === auth.actor);
      const statuses = new Map<string, string>();
      if (sent.length) {
        const { data } = await client.from("wa_partner_outbox").select("ticket,state,template")
          .eq("origin", job.binding).in("ticket", sent.map(r => deliveryKey(config, r)));
        for (const r of sent) {
          const member = noticeParties(r).target.member;
          const name = family.graph.members.find(m => m.id === member)?.name.slice(0, 70) ?? "die andere Person";
          const receipt = data?.find(item => item.ticket === deliveryKey(config, r));
          statuses.set(r.id, statusText(receipt ?? null, name));
        }
      }
      const primary = [requestLine(first, family.graph), statuses.get(first.id), prompt].filter(Boolean).join("\n");
      const shown = [primary];
      for (const r of page.slice(1, 6)) {
        const line = [requestLine(r, family.graph), statuses.get(r.id)].filter(Boolean).join("\n");
        if (shown.join("\n\n").length + line.length > 900) break;
        shown.push(line);
      }
      const buttons = incoming ? requestButtons(config, job.binding, first) : removable ? [removeButton(config, job.binding, first)] : [];
      if (page.length > 1) buttons.push(nextRequest(config, job.binding, row.family_revision ?? null, page[1].id));
      const heading = rows.length > 1 ? "Anfrage " + (offset + 1) + " von " + rows.length + " · Auswahl gilt für die erste Anfrage\n" : "";
      return { private: true, text: heading + shown.join("\n\n"), buttons: buttons.length ? buttons : undefined,
        familyRevision: family.revision, conversational: true, ...snapshot(row) };
    }
    if (family && result.next === undefined) return { private: true, text: command.kind === "show" ? fitText(result.text) : (result.text.length > 3900 ? "Das sind viele Angaben. Nach wem suchst du?" : result.text),
      ...(unresolvedSubject(command,memory.notes,family) && {unresolvedSubject:true}),
      refs: command.kind === "profiles" && (command.query.type === "next" || command.query.type === "dates")
        ? birthdayRefs() : focusFor(command,memory.notes,family,ctxRev,result.schoolMember),
      familyRevision: family.revision, conversational: true, ...snapshot(row) };
    const response = { private: true, text: offer && command.kind==="learningOff"
      ? "Alles klar, dann bleibt das automatische Lernen aus." : (result.next !== undefined && ui?.text) || result.text };
    if (result.next === undefined) return { ...response, ...snapshot(row) };
    const supportsShared = row.family_revision !== undefined;
    const content = seal(config, "outbox:" + job.event_key, { ...response, to });
    if ((command.kind==="privateNotes" || command.kind==="cases") && result.next) {
      // Preserve any legacy unsplit record until a regular shared write migrates it.
      const prior=decodePersonalBlob(config,key,row.sealed);
      const value=prior && "notes" in prior ? {...prior,privateNotes:result.next.privateNotes,cases:result.next.cases} : splitMemory(result.next).personal;
      // Expired entries leave with any change, as the privacy page promises.
      const kept = value.episodes ? { ...value, episodes: activeEpisodes(value.episodes, now) } : value;
      const cipher=seal(config,key,kept);
      if (cipher.length>8192) return {private:true,text:"Dein privater Speicher ist voll. Bitte lösche zuerst eine private Notiz oder einen Vorgang."};
      const {data,error}=await client.rpc("wa_memory_save",{...lease,expected:revision,sealed_value:cipher,content,update_family:false});
      if (error || !data) throw Error("Private checkpoint failed");
      return null;
    }
    if (supportsShared) {
      const split = result.next ? sealSplitFitting(attributeNotes(memory, result.next, auth.actor, now), now) : { personalCipher: null, familyCipher: null };
      // The database limit applies to base64 ciphertext, not character count.
      if (result.next && !split) {
        return { private: true, text: ui?.full ?? "Der Platz für deine Notizen ist voll. Kürze eine Notiz oder lösche eine mit „Vergiss“." };
      }
      const args = {
        ...lease,
        expected: revision,
        sealed_value: split!.personalCipher,
        expected_family: row.family_revision ?? null,
        family_sealed: split!.familyCipher,
      };
      const cmd = command;
      const changed = cmd.kind !== "familyRequest" ? undefined : cmd.action === "ask" ? result.next?.requests?.at(-1)
        : cmd.action === "decide" ? result.next?.requests?.find(r => r.id === cmd.id && r.answer) : undefined;
      if (changed && args.family_sealed && family) {
        const ticket = deliveryKey(config, changed);
        const { target } = noticeParties(changed);
        const name = family.graph.members.find(m => m.id === target.member)?.name.slice(0, 70) ?? "die andere Person";
        const checkpoint = {
          ...args, family_sealed: args.family_sealed, target: target.actor, ticket_key: ticket,
          content: seal(config, "outbox:" + job.event_key, { ...response, to, partnerNotice: { ticket, name } }),
        };
        const { data, error } = appointment && changed.handoff
          ? await client.rpc("wa_accept_handoff", { ...checkpoint, appointment,
            origin_binding: changed.handoff.origin, prior_member: changed.from.member, new_member: changed.to.member })
          : await client.rpc("wa_partner_save", { ...checkpoint, asking: !changed.answer || !!changed.withdrawn });
        if (appointment && !error && !data) return { private: true, text: handoffStale };
        if (error || !data) throw new Error("Request checkpoint failed");
        await drainPartnerNotices(client, config, ticket).catch(() => console.warn("whatsapp.request_notification_failed"));
      } else {
        const { data, error } = await client.rpc("wa_memory_save", { ...args, content, update_family: true });
        if (error || !data) throw new Error("Memory checkpoint failed");
      }
      return null;
    }
    const encrypted = result.next ? sealFitting(result.next, now) : null;
    // The database limit applies to base64 ciphertext, not character count.
    if (result.next && !encrypted) {
      return { private: true, text: "Der Platz für deine Notizen ist voll. Kürze eine Notiz oder lösche eine mit „Vergiss“." };
    }
    const { data, error } = await client.rpc("wa_memory_save", {
      ...lease, expected: revision, sealed_value: encrypted, content,
    });
    if (error || !data) throw new Error("Memory checkpoint failed");
    return null;
  }
  async function rideEvidence(to: string, person: string, day: string) {
    const row = await load();
    if (!row.family_revision) return;
    const family = await loadFamily(client, config, job.binding, to, auth);
    if (!family) return;
    const { sameDayNotes } = await import("./shared-evidence");
    const notes = sameDayNotes(decode(row), family.graph, person, day);
    if (notes.length) return { text: notes.join("\n"), familyRevision: family.revision, ...snapshot(row) };
  }
  async function hasNote(note: string) {
    return noteExists(decode(await load()), note);
  }
  async function retrieve(query:PrivateQuery,text:string,to:string,expected:string|null,turn?:{
    previous?:string;focus?:{event:string;memory:string|null;graph:string};hints:boolean
  }):Promise<Reply> {
    const row=await load();
    const {revision}=row;
    const ctxRev=contextRev(row);
    if (row.learning_pending) return {private:true,text:"Ich prüfe noch die letzte Änderung. Frag mich bitte gleich noch mal."};
    const liveRev = revision ?? row.family_revision ?? null;
    if (!expected || liveRev!==expected) return {private:true,text:"Da hat sich gerade etwas geändert. Frag mich bitte noch mal."};
    const memory=decode(row);
    const enabled = learningFeatureEnabled(job.binding);
    const family = await loadFamily(client,config,job.binding,to,auth);
    const local = family ? scopedLocalEvidence(memory, family.graph, text, query) : [];
    const base={private:true,conversational:true,...snapshot(row)};
    if (local.length && family) {
      const answerText=local.length===1?"„"+noteDisplay(memory, family.graph)(local[0])+"“":"Welche der Absprachen meinst du genau?";
      // A local note is authorized for display, never for model history.
      // Keep just the masked question for a follow-up, and skip learning.
      const refs = remember(text, "", ctxRev);
      refs.exchange.received = new Date().toISOString();
      refs.exchange.earlierOnly = true;
      return {...base, familyRevision:family.revision, personalLookup:true, text:answerText, refs};
    }
    if (enabled && family) {
      // Only a reference survives the turn. Re-authorize its evidence before resolving pronouns.
      const prior=turn?.focus;
      const focus=prior ? prior.graph===family.revision && prior.memory===ctxRev ? prior.event : undefined : turn?.previous;
      const plans=scopedPlans(memory,family.graph,text,query,new Date(),focus);
      const hit=await searchPlans(auth.actor,text,plans,publicProfile(memory),
        turn?.hints && memory.planHints !== false && !query.history,
        query.history ? undefined : focus);
      if (hit && Date.parse(hit.expires)>Date.now()) return {...base,familyRevision:family.revision,expires:hit.expires,learnedPlan:true,
        refs:query.history ? undefined : {visible:[],more:false,filter:{match:null,from:null,through:null},
          planFocus:{event:hit.event,memory:ctxRev,graph:family.revision}},
        watch:hit.watch,text:hit.text};
    }
    return {...base,text:query.anchor && text.includes(query.anchor) && query.anchor.length<=60 &&
      /^[\p{L}\p{M} -]+$/u.test(query.anchor)
      ? "Zu „"+query.anchor+"“ finde ich keine eindeutige Absprache."
      : "Ich bin nicht sicher, worauf du dich beziehst. Gib mir kurz ein Stichwort."};
  }
  async function profile(current?:string, getFamily?: () => ReturnType<typeof loadFamily>) {
    if (!auth.scopes.includes("tasks.read")) throw Error("Profile unavailable");
    const row = await load();
    const { revision } = row;
    const memory = decode(row);
    const graph = getFamily && (memory.details?.some(d => d.kind === "hobby" && d.relationship === "self"))
      ? (await getFamily())?.graph : undefined;
    const speakers = graph?.members.filter(member => member.linked_user_id === auth.actor);
    const hasPastime = !!graph && speakers?.length === 1 &&
      currentDetails(memory.details ?? [], graph, speakers[0].name, new Date()).some(d => d.kind === "hobby");
    return {
      activePlanEvents:learningFeatureEnabled(job.binding) ?
      memory.plans?.flatMap(g=>g.versions.filter(v=>!v.ended && Date.parse(v.expires)>Date.now()).map(v=>v.event)) : undefined,
      hasPastime,
      allowRecall:(!!current && hasLocalHit(memory,current)) || (!!current && learningFeatureEnabled(job.binding) && (row.learning_pending || !!memory.plans?.some(g=>g.versions.length))),
      hasDetails:!!memory.details?.length,
      privateNames: familyFacts(memory.notes).map(f => f.person),
      preferences: publicProfile(memory),
      personalRevision: revision ?? null,
      revision: revision ?? row.family_revision ?? null,
      contextRevision: contextRev(row),
    };
  }
  async function planningRoutines(day:string,to:string,revision:string) {
    const current=await load();
    if ((current.revision ?? current.family_revision)!==revision) return;
    const memory=decode(current);
    if (memory.initiative === false || !memory.details?.some(d=>d.kind==="routine")) return;
    const family=await loadFamily(client,config,job.binding,to,auth);
    if (!family) return;
    const weekday=new Date(day).getUTCDay()||7;
    const now=new Date();
    const items=family.graph.members.flatMap(m=>currentDetails(memory.details??[],family.graph,m.name,now))
      .filter(d=>d.kind==="routine" && days(d.value).size===1 && days(d.value).has(weekday))
      .map(d=>d.value);
    return {items,revision:family.revision};
  }
  function mergeDayRoutines(memory: Memory, day: string, familyGraph: Awaited<ReturnType<typeof loadFamily>> | undefined, now: Date) {
    const manual = routinesForDay(memory.notes, day);
    if (!familyGraph || !memory.details?.some(d => d.kind === "routine")) return manual;
    const weekday = new Date(day + "T00:00:00Z").getUTCDay() || 7;
    const seen = new Set(manual.map(n => normalize(n)));
    const merged = [...manual];
    for (const member of familyGraph.graph.members) {
      const details = currentDetails(memory.details, familyGraph.graph, member.name, now);
      for (const detail of details) {
        if (detail.kind !== "routine") continue;
        const routineDays = days(detail.value);
        if (!routineDays.size || !routineDays.has(weekday)) continue;
        const label = normalize(detail.value).includes(normalize(member.name))
          ? detail.value
          : `${member.name}: ${detail.value}`;
        const k = normalize(label);
        if (!seen.has(k) && !seen.has(normalize(detail.value))) {
          seen.add(k);
          merged.push(label);
        }
      }
    }
    return merged;
  }
  function activeBriefingPlans(memory: Memory, familyGraph: Awaited<ReturnType<typeof loadFamily>> | undefined, revision: string | null | undefined, now: Date) {
    if (!familyGraph || !revision || !learningFeatureEnabled(job.binding)) return { plans: [] as BriefingPlan[], plansExpires: undefined as string | undefined };
    const active = plansAt(memory, familyGraph.graph, now).slice(0, 3);
    if (!active.length) return { plans: [] as BriefingPlan[], plansExpires: undefined as string | undefined };
    const names = new Map(familyGraph.graph.members.map(m => [m.id, m.name]));
    return {
      plans: active.map(p => ({ person: names.get(p.member), statement: p.statement })),
      plansExpires: new Date(Math.min(...active.map(p => Date.parse(p.expires)))).toISOString(),
    };
  }
  async function routines(day: string, to?: string) {
    if (!auth.scopes.includes("tasks.read")) throw Error("Profile unavailable");
    const row = await load();
    const { revision } = row;
    const memory = decode(row);
    const { short, emojis, tone, initiative } = memory;
    const now = new Date();
    const family = to ? await loadFamily(client, config, job.binding, to, auth).catch(() => undefined) : undefined;
    const items = mergeDayRoutines(memory, day, family, now);
    const birthdays: BriefingBirthday[] = family ? birthdaysOnDay(family.graph.members, day) : [];
    const { plans, plansExpires } = activeBriefingPlans(memory, family, revision ?? row.family_revision, now);
    return {
      items,
      birthdays,
      plans,
      plansExpires,
      familyMemoryRevision: row.family_revision ?? undefined,
      familyRevision: family?.revision,
      initiative,
      preferences: { short, emojis, tone },
      revision: revision ?? undefined,
      contextRevision: contextRev(row) ?? undefined,
    };
  }
  async function weekContext(startDay: string, endDay: string, to: string) {
    if (!auth.scopes.includes("tasks.read")) throw Error("Profile unavailable");
    const row = await load();
    const { revision } = row;
    const memory = decode(row);
    const { short, emojis, tone } = memory;
    const now = new Date();
    const family = await loadFamily(client, config, job.binding, to, auth).catch(() => undefined);
    const routinesByDay: Record<string, string[]> = {};
    const birthdaysByDay: Record<string, BriefingBirthday[]> = {};
    const startMs = Date.parse(startDay + "T00:00:00Z");
    const endMs = Date.parse(endDay + "T00:00:00Z");
    for (let ms = startMs; ms <= endMs; ms += 86400000) {
      const d = new Date(ms).toISOString().slice(0, 10);
      routinesByDay[d] = mergeDayRoutines(memory, d, family, now);
      if (family) birthdaysByDay[d] = birthdaysOnDay(family.graph.members, d);
    }
    const { plans, plansExpires } = activeBriefingPlans(memory, family, revision ?? row.family_revision, now);
    return {
      routinesByDay,
      birthdaysByDay,
      plans,
      plansExpires,
      familyMemoryRevision: row.family_revision ?? undefined,
      familyRevision: family?.revision,
      preferences: { short, emojis, tone },
      revision: revision ?? undefined,
      contextRevision: contextRev(row) ?? undefined,
    };
  }
  async function requestCounts(to:string) {
    if (!auth.scopes.includes("tasks.read")) throw Error("Requests unavailable");
    const row = await load();
    const family = await loadFamily(client,config,job.binding,to,auth);
    if (!family || row.family_revision === undefined) throw Error("Requests unavailable");
    const pending = visibleRequests(decode(row),family.graph,new Date()).filter(request => !request.answer);
    return {
      incoming: pending.filter(request => request.to.actor === auth.actor).length,
      outgoing: pending.filter(request => request.from.actor === auth.actor).length,
      familyRevision: family.revision, familyMemoryRevision: row.family_revision ?? undefined,
    };
  }
  async function sharedContext(to: string, query = "") {
    if (!auth.scopes.includes("tasks.read")) throw Error("Profile unavailable");
    const row = await load();
    const memory = decode(row);
    const now = new Date();
    const family = await loadFamily(client, config, job.binding, to, auth).catch(() => undefined);
    const members = (family?.graph.members ?? []).map(m => ({ id: m.id, name: m.name }));
    const { shared } = splitMemory(memory);
    const formatted = formatFamilyMemoryForPrompt(shared, members, now, query,
      await searchTerms(auth.actor,query,shared.notes.length));
    const parts: string[] = [];
    if (members.length) {
      parts.push("Familie: " + members.map(m => m.name).join(", "));
    }
    if (formatted) {
      parts.push(formatted);
    }
    const summary = parts.join("\n").slice(0, 1600);
    return {
      summary,
      hasMemory: summary.length > 0,
      familyRevision: family?.revision,
      familyMemoryRevision: row.family_revision ?? undefined,
    };
  }
  return { rideEvidence, hasNote, retrieve, planningRoutines, recall, reference, summary, path, preferences, handle, profile, routines, weekContext, sharedContext, requestCounts };
}
