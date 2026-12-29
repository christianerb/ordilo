import { collectivePlacement } from "@/lib/agent/household-location";
import { maxFamilyCipher } from "@/lib/family-memory/limits";
import { socialTurn } from "@/lib/agent/voice";
import {observePlan,planSubject} from "@/lib/agent/observe-plan";
import "server-only";
import { z } from "zod";
import { masked } from "@/lib/agent/conversation";
import { key } from "@/lib/agent/family-graph";
import { mentionsProfile } from "@/lib/agent/family-names";
import { learningFeatureEnabled, learningWorkerEnabled } from "@/lib/agent/capabilities";
import { authorizedMember, eligible, learn, validUntil } from "@/lib/agent/learning";
import { compactMemory, memoryCommand, memorySchema, personalMemorySchema, sharedFamilyMemorySchema, splitMemory } from "@/lib/agent/memory";
import { explicitColor, explicitFriend, applyEveryday, everydayKind, everydaySubject, isEverydayAllowed, speakerProfile } from "@/lib/agent/everyday";
import { observeEveryday } from "@/lib/agent/observe-everyday";
import { applyHouseholdNote, isEligibleHouseholdText, isHouseholdContactPhoneText, observeHouseholdNote } from "@/lib/agent/observe-household";
import { observeTurn } from "@/lib/agent/observe-turn";
import type { createClient } from "@/lib/supabase/admin";
import { digest, open, seal, type Config } from "./config";
import { readContext } from "./context";
import { loadFamily, profilesAllowed } from "./family";
import { decodeMergedMemory, familyMemoryCipherConfig, familyMemoryKey, memoryKey } from "./memory";
import type { Inbound } from "./messages";
import { parseProactiveCommand } from "./proactive";

type Client = ReturnType<typeof createClient>;
type Job = {id:number;lease:string;binding:string;event_key:string};
type Auth = {actor:string;family:string;scopes:string[]};
const queueEntry = z.object({
  id:z.number(), claim:z.uuid(), event:z.string().regex(/^[a-f0-9]{64}$/),
  binding:z.uuid(),actor:z.uuid(),family:z.uuid(),scopes:z.array(z.string()),
  revision:z.uuid(),memory:z.string(),input:z.string(),received:z.iso.datetime({offset:true}),
  family_revision:z.uuid().nullable().optional(),
  family_memory:z.string().nullable().optional(),
});
const snapshot = z.strictObject({
  to:z.string(),text:z.string().max(600), graph:z.string(), target:z.uuid().nullable(), gap:z.boolean(),voice:z.boolean(),planOnly:z.boolean().optional(),selfOnly:z.boolean().optional(),householdOnly:z.boolean().optional()
});

function enabled(binding:string, to:string) {
  return learningFeatureEnabled(binding) && profilesAllowed(binding,to);
}

function schoolAllowed(memory:z.infer<typeof memorySchema>, graph:Awaited<ReturnType<typeof loadFamily>> extends infer F ? F extends {graph:infer G} ? G : never : never, memberId:string, at?:Date) {
  if (memory.learningOff || memory.disabledEducation?.includes(memberId)) return false;
  const grant=memory.learning?.find(g=>g.memberId===memberId);
  if (grant) return Boolean(authorizedMember(graph,grant)) && (!at || at.getTime()>=Date.parse(grant.since));
  return Boolean(eligible(graph,memberId));
}

function everydayAllowedAny(memory:z.infer<typeof memorySchema>, graph:Awaited<ReturnType<typeof loadFamily>> extends infer F ? F extends {graph:infer G} ? G : never : never, memberId:string, at?:Date) {
  return everydayKind.options.some(field => {
    if (!isEverydayAllowed(memory,graph,memberId,field)) return false;
    const grant=memory.everyday?.find(g=>g.memberId===memberId && g.field===field);
    return !grant || !at || at.getTime()>=Date.parse(grant.since);
  });
}

function eligibleEnvelope(msg: Inbound) {
  const isPureQuestion = msg.text.includes("?") && !/[.!]\s+\S/u.test(msg.text);
  return msg.command==="text" && !!msg.messageId && !msg.context && !msg.forwarded &&
    !msg.part && !msg.media && !msg.afterFile && !msg.voice && !msg.run && !!msg.text &&
    msg.text.length<=600 && !memoryCommand(msg.text) && !socialTurn(msg.text) &&
    !parseProactiveCommand(msg.text) && !isPureQuestion;
}

export function eligibleMessage(msg:Inbound) {
  return eligibleEnvelope(msg) && masked(msg.text)===msg.text &&
    !/[\p{Cc}“”„«»"<>]|https?:\/\/|(?!(?:19|20)\d{2}\b)\p{N}{4}/iu.test(msg.text);
}

export function eligibleHouseholdMessage(msg: Inbound) {
  return eligibleMessage(msg) || (eligibleEnvelope(msg) && isHouseholdContactPhoneText(msg.text));
}

// Stage only an encrypted copy of the user's own eligible turn. No model in the delivery path.
export async function stageLearning(client:Client, config:Config, job:Job, auth:Auth, message:Inbound, transcript?:string, onInitial?: (digest: string) => void) {
  if (!enabled(job.binding,message.to)) return;
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),750);
  try {
    return await Promise.race([
      prepareLearning(client,config,job,auth,message,controller.signal,transcript,onInitial),
      new Promise<undefined>(resolve=>controller.signal.addEventListener("abort",()=>resolve(undefined),{once:true})),
    ]);
  } finally {clearTimeout(timeout);}
}

async function prepareLearning(client:Client, config:Config, job:Job, auth:Auth, message:Inbound,
  signal:AbortSignal, transcript?:string, onInitial?: (digest: string) => void) {
  const voice=!!message.voice;
  if (voice && !transcript) return;
  const msg:Inbound=voice ? {...message,voice:undefined,text:transcript!,command:"text"} : message;
  const standardEligible = eligibleMessage(msg);
  const householdPhoneOnly = !standardEligible && eligibleHouseholdMessage(msg);
  if (!enabled(job.binding,msg.to) || (!standardEligible && !householdPhoneOnly)) return;
  const lease = {job:job.id,claim:job.lease};
  const {data,error} = await client.rpc("wa_memory_read",lease).abortSignal(signal);
  if (error || !data) return;
  const memory = decodeMergedMemory(config, memoryKey(job.binding, auth), auth.family, data);
  if (memory.learningOff) return;
  const ctxRev = data.context_revision !== undefined ? (data.context_revision ?? null) : (data.revision ?? null);
  const family = await loadFamily(client,config,job.binding,msg.to,auth,signal);
  if (!family) return;
  const names = family.graph.members.map(m=>m.name);
  const named = householdPhoneOnly ? [] : family.graph.members.filter(m=>mentionsProfile(msg.text,m.name,names));
  // Collective storage statements describe the household, not the speaker's personal routine.
  const storage = named.length===0 && collectivePlacement(msg.text);
  const householdRoute = householdPhoneOnly || storage;
  const plan = householdRoute ? undefined : planSubject(family.graph,memory,msg.text);
  let target = named.length===1 ? named[0] : undefined;
  let prior:string|undefined;
  if (!householdRoute && !target && named.length===0 && !voice) {
    const history=await client.rpc("wa_agent_context",lease).abortSignal(signal);
    const focus=!history.error && history.data && readContext(config,job.binding,auth,history.data)?.familyFocus;
    if (focus && focus.field==="school" && focus.gap && focus.institution!=="kita" &&
        focus.graph===family.revision && focus.memory===ctxRev) {
      const matches = family.graph.members.filter(m => key(m.name) === focus.person);
      const member = matches.length === 1 ? matches[0] : undefined;
      const grant = member && memory.learning?.find(g => g.memberId === member.id);
      if (member && schoolAllowed(memory, family.graph, member.id) && history.data?.source &&
          (!grant?.fact || Date.parse(grant.fact.validUntil) <= Date.now())) {
        target = member;
        prior = history.data.source;
      }
    }
  }
  const self = !householdRoute && !target && named.length===0 && speakerProfile(family.graph, msg.text);
  const selfOnly = !!self && everydayAllowedAny(memory, family.graph, self.id);
  if (self && selfOnly) target = self;
  const canSchoolOrEveryday = (memberId:string) =>
    schoolAllowed(memory, family.graph, memberId) || (!prior && everydayAllowedAny(memory, family.graph, memberId));
  if (target && !canSchoolOrEveryday(target.id) && plan?.id !== target.id) target = undefined;
  const planOnly=!target && !!plan;
  if (planOnly) target=plan;
  const householdOnly = householdRoute || (!target && isEligibleHouseholdText(msg.text));
  if (!target && !householdOnly) return;
  const cipher=seal(config,"learning:"+job.event_key,{
    voice,to:msg.to,text:msg.text,target:target ? target.id : null,gap:!!prior,planOnly,selfOnly,...(householdOnly ? { householdOnly: true } : {}),graph:family.revision
  });
  // Voice transcripts learn automatically by default unless strict confirmation is enabled via env.
  const requireVoiceConfirm = voice && process.env.ORDILO_AGENT_VOICE_CONFIRM === "1";
  const supportsShared = data.family_revision !== undefined;
  const split = supportsShared ? splitMemory(memory) : null;
  const stageArgs = {
    ...lease,
    expected_revision: data.revision ?? null,
    cipher,
    voice: requireVoiceConfirm,
    prior,
    ...(!data.revision ? { initial_memory: seal(config, memoryKey(job.binding, auth), split ? split.personal : memory) } : {}),
    ...(supportsShared ? {
      expected_family: data.family_revision ?? null,
      ...(!data.family_revision ? { initial_family_memory: seal(familyMemoryCipherConfig(config), familyMemoryKey(auth.family), split!.shared) } : {}),
    } : {}),
  };
  // The RPC can commit even if the client times out. Bind the outbox to this exact insert.
  if (stageArgs.initial_memory) onInitial?.(digest(config, "initial-memory", stageArgs.initial_memory));
  const result=await client.rpc("wa_stage_learning", stageArgs).abortSignal(signal);
  if (result.error) throw Error("Learning unavailable");
  if (result.data && requireVoiceConfirm) return {id:"transcript:"+job.event_key,title:"Stimmt so"};
}

export async function confirmTranscript(client:Client,config:Config,job:Job,msg:Inbound) {
  if (!enabled(job.binding,msg.to) || msg.forwarded || !msg.context || msg.command!=="button" ||
      !msg.button || !/^transcript:[a-f0-9]{64}$/.test(msg.button)) return false;
  const result=await client.rpc("wa_confirm_learning",{job:job.id,claim:job.lease,
    original:msg.button.slice("transcript:".length),reply_to:digest(config,"sent",msg.context)});
  return !result.error && result.data===true;
}

async function proposal(client:Client,config:Config,job:z.infer<typeof queueEntry>): Promise<{ cipher: string | null; familyCipher?: string | null }> {
  const turn=snapshot.parse(open(config,"learning:"+job.event,job.input));
  if (!enabled(job.binding,turn.to)) return { cipher: null };
  const supportsShared = job.family_revision !== undefined;
  const memory=decodeMergedMemory(config, memoryKey(job.binding, job), job.family, {
    sealed: job.memory,
    family_sealed: job.family_memory ?? null,
  });
  if (memory.learningOff) return { cipher: null };
  const grant=memory.learning?.find(g=>g.memberId===turn.target);
  const observed=new Date(job.received);

  const family=await loadFamily(client,config,job.binding,turn.to,job);
  if (!family || family.revision!==turn.graph) return { cipher: null };
  const speakerName=family.graph.members.find(m=>m.linked_user_id===job.actor)?.name?.trim().slice(0,40);
  const checkArgs = supportsShared && job.family_revision
    ? { job: job.id, claim: job.claim, expected_revision: job.revision, expected_family: job.family_revision }
    : { job: job.id, claim: job.claim, expected_revision: job.revision };
  const plan = turn.householdOnly ? undefined : planSubject(family.graph, memory, turn.text, observed);
  const school = !!turn.target && !turn.selfOnly && !turn.planOnly && !turn.householdOnly && schoolAllowed(memory, family.graph, turn.target, observed);
  const subject = turn.target && !turn.householdOnly ? everydaySubject(family.graph, turn.text, { gap: turn.gap, target: turn.target, planOnly: turn.planOnly }) : undefined;
  const everyday = subject && everydayAllowedAny(memory, family.graph, subject, observed);
  const household = isEligibleHouseholdText(turn.text);
  if (!school && !everyday && !plan && !household) return { cipher: null };
  const allowed=await client.rpc("wa_check_learning", checkArgs);
  if (allowed.error) throw Error("Learning check failed");
  if (!allowed.data || !enabled(job.binding,turn.to)) return { cipher: null };
  const observation = school && turn.target ? await observeTurn(job.actor, {
    text: turn.text, members: family.graph.members, now: Date.now(), revision: family.revision,
    gap: turn.gap ? { field: "education", memberId: turn.target, revision: turn.graph,
      expiresAt: observed.getTime() + 600000 } : undefined,
  }) : undefined;
  const source=turn.voice?"confirmed_transcript":"text";
  let next;
  let ranModel = Boolean(school);
  let personalCandidate = false;
  if (observation && turn.target && observation.memberId===turn.target) {
    const learning=learn(memory.learning??[],family.graph,turn.target,{
      value:observation.value,event:job.event,observed:observed.toISOString(),validUntil:validUntil(observed),
      institution:observation.field,source,...(speakerName ? { sharedBy: speakerName } : {}),
    },observation.correction || (turn.gap && !!grant?.conflict),new Date(),true);
    if (learning) next={...memory,learning};
  } else if (subject && everyday && !observation) {
    if (ranModel) {
      const check=await client.rpc("wa_check_learning", checkArgs);
      if (check.error || !check.data || !enabled(job.binding,turn.to)) return { cipher: null };
    }
    ranModel = true;
    const raw=explicitFriend(family.graph,subject,turn.text) ?? explicitColor(family.graph,subject,turn.text) ?? await observeEveryday(job.actor,turn.text);
    personalCandidate = raw.speaker || raw.intent !== "ignore";
    if ((!!turn.selfOnly || turn.gap) === raw.speaker) {
      const updated = applyEveryday(memory,family.graph,subject,turn.text,raw,observed,source,new Date());
      if (updated && speakerName && updated.details) {
        next = {
          ...updated,
          details: updated.details.map(d =>
            d.observed === observed.toISOString() && !d.sharedBy ? { ...d, sharedBy: speakerName } : d
          ),
        };
      } else {
        next = updated;
      }
    }
  }
  if (plan && !next && !observation) {
    if (ranModel) {
      const check=await client.rpc("wa_check_learning", checkArgs);
      if (check.error || !check.data || !enabled(job.binding,turn.to)) return { cipher: null };
    }
    ranModel = true;
    const updated=await observePlan({actor:job.actor,graph:family.graph,memory,member:plan.id,
      text:turn.text,source,observed,event:job.event,
      onCandidate: () => { personalCandidate = true; },
      reauthorize: async () => {
        const check = await client.rpc("wa_check_learning", checkArgs);
        return !check.error && !!check.data && enabled(job.binding, turn.to);
      },
    },new Date());
    if (updated && speakerName && updated.plans) {
      next = {
        ...updated,
        plans: updated.plans.map(g => ({
          ...g,
          versions: g.versions.map(v => v.event === job.event && !v.sharedBy ? { ...v, sharedBy: speakerName } : v),
        })),
      };
    } else {
      next = updated;
    }
  }
  // An opt-out, failed correction or rejected personal detail must never become
  // a permanent household note via the fallback classifier.
  const names = family.graph.members.map(m=>m.name);
  // A single, completed placement describes the object even if the speaker moved it.
  const placement = /^ich (?:habe|hab) (?:die|den|das) [\p{L}-]+ (?:jetzt )?(?:dauerhaft )?(?:im|in|am|auf|unter|hinter|neben) [\p{L} -]{2,60} (?:abgelegt|verstaut|gelegt|gestellt|aufbewahrt)[.!]?$/iu.test(turn.text.trim());
  const firstPerson = /(?<![\p{L}\p{M}])(?:ich|mein(?:e|em|en|er|es)?|mir|mich|i|my|me|yo|mi|mis|io|mio|mia|je|mon|ma)(?![\p{L}\p{M}])/iu.test(turn.text);
  const scopedPerson = personalCandidate || names.some(name=>mentionsProfile(turn.text,name,names)) ||
    (firstPerson && !placement);
  if (household && !next && !observation && (!scopedPerson || turn.householdOnly && isHouseholdContactPhoneText(turn.text))) {
    if (ranModel) {
      const check = await client.rpc("wa_check_learning", checkArgs);
      if (check.error || !check.data || !enabled(job.binding, turn.to)) return { cipher: null };
    }
    const raw = await observeHouseholdNote(job.actor, turn.text, memory.notes);
    const updated = applyHouseholdNote(memory, turn.text, raw);
    if (updated) next = updated;
  }
  if (!next || (await loadFamily(client,config,job.binding,turn.to,job))?.revision!==turn.graph) return { cipher: null };
  const now=new Date();
  // Expired entries leave with any change, as the privacy page promises.
  for (const candidate of [compactMemory(next, now, false), compactMemory(next, now, true)]) {
    if (supportsShared) {
      const { personal, shared } = splitMemory(memorySchema.parse(candidate));
      const personalCipher = seal(config, memoryKey(job.binding, job), personalMemorySchema.parse(personal));
      const familyCipher = seal(familyMemoryCipherConfig(config), familyMemoryKey(job.family), sharedFamilyMemorySchema.parse(shared));
      if (personalCipher.length <= 8192 && familyCipher.length <= maxFamilyCipher) {
        return { cipher: personalCipher, familyCipher };
      }
    } else {
      const cipher=seal(config,memoryKey(job.binding,job),memorySchema.parse(candidate));
      if (cipher.length<=8192) return { cipher };
    }
  }
  return { cipher: null };
}

export async function runLearning(client:Client,config:Config) {
  if (!learningWorkerEnabled()) return;
  let lease: {job: number; claim: string} | undefined;
  try {
    const {data,error}=await client.rpc("wa_claim_learning",{});
    if (error) throw Error("Claim unavailable");
    if (!data) return;
    const job=queueEntry.parse(data);
    lease = { job: job.id, claim: job.claim };
    const { cipher, familyCipher } = await proposal(client,config,job);
    const completeArgs = familyCipher !== undefined
      ? { job: job.id, claim: job.claim, cipher, family_cipher: familyCipher }
      : { job: job.id, claim: job.claim, cipher };
    const result=await client.rpc("wa_complete_learning", completeArgs);
    if (result.error) throw Error("Write unavailable");
    console.info("whatsapp.learning",{outcome:!result.data?"stale":(cipher || familyCipher)?"learned":"skipped"});
    if (result.data === true) return true;
  } catch {
    // The short lease bounds retries. Never log text, provider errors or identities.
    console.warn("whatsapp.learning_failed");
  }
  if (lease) {
    try {
      const result = await client.rpc("wa_defer_learning", lease);
      return !result.error && result.data === true;
    } catch { /* The lease expires even if the database is unavailable. */ }
  }
}
