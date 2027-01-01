import { privateQualifier } from "@/lib/agent/private-notes";
import { memoryCommand } from "@/lib/agent/memory";
import "server-only";
import { captureRequest, captureSelection } from "@/lib/agent/capture";
import { conversationalPilot, extendedPilot, learningFeatureEnabled } from "@/lib/agent/capabilities";
import { interruptedExchange } from "@/lib/agent/conversation";
import { dialogueIdentity, familyDialogue } from "@/lib/agent/family-dialogue";
import { temporaryRequest } from "@/lib/agent/temporary";
import { digest, seal, type Config } from "./config";
import { readContext, storeContext } from "./context";
import { acknowledge } from "./delivery";
import { authority, type Access, type Backend, type Job, type LinkedJob, type Outcome } from "./job";
import { stageLearning } from "./learning";
import { inbound, type Inbound, type Reply } from "./messages";
import { route } from "./routing";
import { spokenMedia, spokenRequest } from "./spoken";
import type { VoiceTiming } from "./voice";
import { weekReply } from "./week";
import { forSpeech } from "./week-presentation";
import { welcome } from "./welcome";

async function recordVoiceTiming(client: Backend, job: Job, sample: VoiceTiming) {
  try {
    const result = await client.rpc("wa_voice_metrics", {
      job: job.id, claim: job.lease, download_ms: sample.downloadMs, transcription_ms: sample.transcriptionMs,
    }).abortSignal(AbortSignal.timeout(400));
    if (!result.error) return;
  } catch { /* Optional, including during a rolling migration. */ }
  console.warn("whatsapp.metrics_unavailable");
}

export function shouldStageLearning(
  job: Pick<Job, "binding" | "research_parent">,
  msg: Pick<Inbound, "command" | "voice" | "fragmentCount"> & { text?: string },
  response: Pick<Reply, "buttons" | "personalLookup" | "fileSearch" | "deferred" | "archiveDoc">,
  transcript?: string,
) {
  if (!job.binding || job.research_parent || msg.fragmentCount) return false;
  if (temporaryRequest(transcript ?? msg.text ?? "") !== undefined) return false;
  // An explicit edit that was declined or misunderstood cannot be learned
  // through the background observer instead.
  const input = transcript ?? msg.text ?? "";
  if (privateQualifier(input)) return false;
  const request = memoryCommand(input);
  if (request?.kind === "add" || request?.kind === "replace" || request?.kind === "privateNotes") return false;
  if (captureSelection(transcript ?? msg.text ?? "")) return false;
  if (captureRequest(transcript ?? msg.text ?? "") !== undefined) return false;
  if (response.personalLookup || response.fileSearch || response.deferred || response.archiveDoc) return false;
  if (msg.command !== "text" && !(msg.voice && transcript)) return false;
  if (response.buttons && msg.voice && process.env.ORDILO_AGENT_VOICE_CONFIRM === "1") return false;
  return true;
}

async function followUpBlocked(client: Backend, job: Job, auth: Access | undefined, msg: Inbound, file: string): Promise<"file_access" | undefined> {
  const enabled = msg.failureOnly ? extendedPilot : conversationalPilot;
  if (!job.binding || !auth || !enabled(job.binding, msg.to)) return "file_access";
  const access = await client.rpc("wa_file_access", { job: job.id, claim: job.lease, doc: file });
  if (access.error) throw Error("Follow-up check failed");
  if (!access.data) return "file_access";
  if (msg.failureOnly) {
    const status = await client.from("documents").select("status").eq("id", file)
      .eq("family_id", auth.family).eq("uploaded_by", auth.actor).maybeSingle().throwOnError();
    if (status.data?.status !== "failed") return "file_access";
  }
}

async function stage(client: Backend, config: Config, job: LinkedJob, auth: Access, msg: Inbound, response: Reply, transcript?: string) {
  try {
    if (!msg.voice || (transcript && (process.env.ORDILO_AGENT_VOICE_CONFIRM !== "1" || response.text.length+transcript.length<900))) {
      const button=await stageLearning(client,config,job,auth,msg,transcript, initial => {
        if (response.conversational && !response.memoryRevision && !response.contextRevision)
          response.initialMemoryDigest = initial;
      }, response.householdCandidate);
      if (button && !response.buttons) {
        response.private=true;
        response.text+="\n\nHabe ich dich richtig verstanden? „"+transcript+"“ Zum Lernen bitte innerhalb von zehn Minuten bestätigen.";
        response.buttons=[button];
      }
    }
  } catch { console.warn("whatsapp.learning_stage_failed"); }
}

async function withWelcome(client: Backend, config: Config, job: LinkedJob, auth: Access, msg: Inbound, response: Reply): Promise<Reply> {
  try {
    const proposed = {...response};
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        welcome(client,config,job,auth,msg,proposed),
        new Promise<never>((_,reject)=>{ timer=setTimeout(()=>reject(new Error("Welcome timeout")),1500); }),
      ]);
      return proposed;
    } finally { clearTimeout(timer); }
  } catch { console.warn("whatsapp.welcome_unavailable"); }
  return response;
}

type Refs = NonNullable<Reply["refs"]>;
async function continueFamilyThread(client: Backend, config: Config, job: LinkedJob, auth: Access, msg: Inbound,
  output: Omit<Reply, "refs">, refs: Refs, focus: NonNullable<Refs["familyFocus"]>) {
  const { data,error } = await client.rpc("wa_agent_context",{job:job.id,claim:job.lease});
  const history = !error && data ? readContext(config,job.binding,auth,data) : undefined;
  const prior = history?.familyFocus;
  // Never re-send the source of a locally learned fact on a follow-up.
  if (!msg.forwarded && !msg.afterFile && !msg.run && !job.research_parent && !refs.exchange)
    refs.exchange = interruptedExchange(history?.exchange ?? history?.interrupted,focus,job.received_at);
  const fingerprint = digest(config,"family-answer",dialogueIdentity(focus,output.text));
  const turn = familyDialogue(output.text,focus,fingerprint,prior,Date.now());
  refs.familyFocus = turn.next;
  // Only shorten the German local reader’s own output.
  if (!refs.familyFocus.language || /^de(?:-|$)/i.test(refs.familyFocus.language)) output.text = turn.text;
}

export async function processInbox(client: Backend, config: Config, job: Job, payload: unknown): Promise<Outcome | undefined> {
  const msg = inbound.parse(payload);
  if (digest(config, "sender", msg.to) !== job.subject) return { drop: "recipient" };
  const auth = await authority(client, job);
  if (msg.afterFile) {
    const blocked = await followUpBlocked(client, job, auth, msg, msg.afterFile);
    if (blocked) return { drop: blocked };
  }

  // Keep the public story out of family memory, even on an already linked number.
  if (!msg.afterFile && !msg.part && !job.research_parent && (msg.command === "text" || msg.command === "button")) {
    const story = weekReply(msg.text, msg.button);
    if (story) return { finish: "outbox", content: seal(config, "outbox:" + job.event_key, { ...story, to: msg.to }) };
  }
  const receipt = msg.messageId && !msg.part && !msg.afterFile && job.attempts === 1 &&
    job.binding && auth?.scopes.includes("tasks.read") && conversationalPilot(job.binding, msg.to) &&
    digest(config, "inbound", msg.messageId) === job.event_key
    ? acknowledge(config, msg.messageId, job.queued_at) : undefined;
  // Start the optional measurement alongside planning. A failed sample must never retry a turn.
  let measurement: Promise<void> | undefined;
  const timing = (sample: VoiceTiming) => {
    measurement = recordVoiceTiming(client, job, sample);
  };
  let transcript:string | undefined;
  const allowReadAloud = auth?.scopes.includes("tasks.read") && !job.research_parent;
  let spoken = allowReadAloud ? spokenRequest(msg) : undefined;
  const request = spoken ? { ...msg, text: spoken } : msg;
  const routeTranscript = (text: string) => {
    transcript = text;
    if (allowReadAloud) spoken = spokenRequest({ ...msg, command: "text", text });
    return spoken ?? text;
  };
  let [response] = await Promise.all([route(config, client, job, request, auth, timing, routeTranscript), receipt]);
  await measurement;
  if (!response) return; // A split or memory edit already checkpointed the job.
  if (spoken && auth && (spoken !== "Weiter" || response.weekVersion)) {
    const audioReply = forSpeech(response);
    const spokenId = await spokenMedia(client, config, job, auth, msg.to, audioReply);
    if (spokenId) response = { ...audioReply, spokenId, expires: new Date(Math.min(
      response.expires ? Date.parse(response.expires) : Infinity, Date.now()+120000)).toISOString() };
  }
  if (!spoken && auth && job.binding && shouldStageLearning(job, msg, response, transcript))
    await stage(client, config, { ...job, binding: job.binding }, auth, msg, response, transcript);
  const original=response;
  if (auth && job.binding && !job.research_parent && !msg.fragmentCount && !response.personalLookup && learningFeatureEnabled(job.binding))
    response = await withWelcome(client, config, { ...job, binding: job.binding }, auth, msg, response);

  const { refs, ...output } = response;
  if (refs?.familyFocus && auth && job.binding && !msg.context && !msg.part &&
      !output.buttons && !output.fileSearch && !output.calendarRead && output.familyRevision && output.conversational)
    await continueFamilyThread(client, config, { ...job, binding: job.binding }, auth, msg, output, refs, refs.familyFocus);

  const content = seal(config, "outbox:" + job.event_key, { to: msg.to, ...output });
  if (refs && auth && job.binding) {
    const { data, error } = await client.rpc(refs.welcome?"wa_welcome_outbox":"wa_agent_outbox", {
      job: job.id, claim: job.lease, actor: auth.actor, family: auth.family, content,
      sealed: storeContext(config, job.binding, job.event_key, auth, refs),
    });
    if ((error || !data) && refs.welcome) {
      // A lost response may have committed. Only retry against the same inbox lease.
      const current=await client.from("wa_jobs").select("phase,lease").eq("id",job.id).single();
      if (current.error) throw new Error("Welcome checkpoint unknown");
      if (current.data.phase!=="inbox" || current.data.lease!==job.lease) return;
      const {refs:prior,...plain}=original;
      const fallback=seal(config,"outbox:"+job.event_key,{to:msg.to,...plain});
      if (!prior) return { finish: "outbox", content: fallback };
      const retry=await client.rpc("wa_agent_outbox",{
        job:job.id,claim:job.lease,actor:auth.actor,family:auth.family,content:fallback,
        sealed:storeContext(config,job.binding,job.event_key,auth,prior),
      });
      if (!retry.error && retry.data) return;
    }
    if (error || !data) throw new Error("Context checkpoint failed");
    return;
  }
  return { finish: "outbox", content };
}
