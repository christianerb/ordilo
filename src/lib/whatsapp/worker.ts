import { temporaryRequest, temporaryAnswer } from "@/lib/agent/temporary";
import { capturePreview, captureRequest, captureSelection } from "@/lib/agent/capture";
import { caseCommand } from "@/lib/agent/cases";
import { settingsUrl, weekReply, greeting } from "./week";
import { privateNoteCommand } from "@/lib/agent/private-notes";
import { interruptedExchange } from "@/lib/agent/conversation";
import { getAiDataSharingStatus } from "@/lib/ai/consent";
import "server-only";
import { z } from "zod";
import { taskSummarySchema, scopesSchema } from "@ordilo/action-contract";
import { taskReview } from "@/lib/agent/forgotten";
import { berlinDay } from "@/lib/berlin-date";
import type { createClient } from "@/lib/supabase/admin";
import { calendarReadEnabled, calendarWriteFeatureEnabled, conversationalPilot, extendedPilot, learningFeatureEnabled, webSearchEnabled, whatsappPilot } from "@/lib/agent/capabilities";
import { isolatedReply } from "./isolated-answer";
import { transcribeNote, type VoiceTiming } from "./voice";
import { loadFamily, loadTaskAssignees } from "./family";
import { hasCalendarTask } from "@/lib/agent/calendar-request";
import { permissions, calendarWrites, calendarPrefix } from "./permissions";
import { archiveAllowed, archiveSearch } from "./selected-archive";
import { researchCommand } from "./background";
import {proposalHint} from "./initiative";
import { watchDispatch } from "@/lib/agent/watch";
import { decideReminder, watchRequest, watchesEnabled } from "./reminders";
import { placesAllowed, placesReply } from "./places";
import { forSpeech } from "./week-presentation";
import { spokenMedia, spokenRequest, speechAllowed } from "./spoken";
import { monitorReply } from "./web-monitor";
import { whatsappHelp } from "./help";
import { activityReply } from "./activity";
import { personalSourceReply, sourceStillLinked } from "./personal-sources";
import { holidays } from "./holidays";
import { documentRequest } from "@/lib/agent/document-plan";
import { fileDialog } from "./documents";
import { renderList } from "@/lib/agent/replies";
import { dialogueIdentity, familyDialogue } from "@/lib/agent/family-dialogue";
import { readCapture, readContext, storeContext, resumeAfterLookup } from "./context";
import { channelTaskReads } from "@/lib/channels/tasks";
import { digest, open, seal, whatsappConfig, type Config } from "./config";
import { stageLearning, runLearning, confirmTranscript } from "./learning";
import {decideWelcome,welcome} from "./welcome";
import { inbound, replySchema, type Inbound, type Reply } from "./messages";

type Backend = ReturnType<typeof createClient>;
const jobSchema = z.object({
  queued_at: z.string().nullish(),
  research_parent: z.number().positive().nullish(), attempts: z.number().int().positive().optional(), proposal_id: z.uuid().nullish(), id: z.number(), event_key: z.string(), subject: z.string(), binding: z.uuid().nullable(),
  received_at: z.string(), payload: z.string(), phase: z.enum(["inbox", "outbox"]), lease: z.uuid(),
});
type Job = z.infer<typeof jobSchema>;
const access = z.object({ actor: z.uuid(), family: z.uuid(), scopes: scopesSchema });
type Access = z.infer<typeof access>;
const outbound = replySchema.extend({ to: z.string() });

async function authority(client: Backend, job: Job) {
  const { data, error } = await client.rpc("wa_authority", { job: job.id, claim: job.lease });
  if (error) throw new Error("Access check failed");
  return access.safeParse(data).data;
}

async function reply(config: Config, client: Backend, job: Job, msg: Inbound, auth: Access | undefined,
  timing: (sample: VoiceTiming) => void, routeTranscript: (text: string) => string): Promise<Reply | null> {
  const info = (text: string) => ({ text, private: false });
  if (msg.command === "text" && !msg.afterFile && !msg.run && !msg.part &&
      job.binding && auth?.scopes.includes("tasks.read") && conversationalPilot(job.binding,msg.to)) {
    const help = whatsappHelp(msg.text, job.binding);
    if (help) return { private:true, personalLookup:true, text:help };
  }
  if (/^(hilfe|support)[?!.]?$/i.test(msg.text)) return info("Schreib „Offene Aufgaben“ oder „Stopp“ zum Trennen. Hilfe bekommst du bei info@ordilo.de.");
  if (msg.command === "stop") return info("WhatsApp ist getrennt.");
  if (msg.command === "pair" && job.binding && !auth) {
    const { pairingChoice } = await import("./nudge-choice");
    return pairingChoice(config, job.binding, msg.to, "Prüfe deine Nummer unter „Verbindungen“ und gib den Zugriff dort frei: " + settingsUrl + "\nMit Lesefreigabe und KI-Einwilligung kann Ordilo auch Familienprofile, Termine und Dokumente lesen und sich Infos für deine Familie merken. PDFs und Fotos werden dann automatisch für eure Familie abgelegt. Gib den Zugriff nur frei, wenn du das möchtest. https://ordilo.de/datenschutz");
  }
  if (!job.binding || !auth) {
    if (msg.button?.startsWith("nudge-choice:"))
      return info("Bitte gib WhatsApp zuerst unter „Verbindungen“ in Ordilo frei und tippe dann noch einmal auf deine Auswahl.");
    return info("Hallo! Zum Kennenlernen schreib „" + greeting + "“ oder verbinde dein Konto. Schick persönliche Infos bitte erst nach der Freigabe. " + settingsUrl);
  }
  // A combined turn has already reserved its one model answer. A retry
  // must never redispatch its component messages as standalone commands.
  if (msg.fragmentCount) {
    // A sealed split child already has a plan. Send it through the dialog's
    // normal consent and scope checks without reinterpreting the parent.
    // A saved proposal is only shown again there, before the text is read.
    if ((msg.part || job.proposal_id) && msg.command === "text" && !job.research_parent) {
      const { dialog } = await import("./dialog");
      return dialog(client, config, { ...job, binding: job.binding }, auth, msg);
    }
    if (calendarWrites(job.binding, msg.to, auth.scopes)) {
      const { resumeCalendar } = await import("./calendar-actions");
      const saved = await resumeCalendar(client, config, job, auth.family);
      if (saved) return saved;
    }
    return { private: true, personalLookup: true, text: "Bitte schick mir deine letzte Nachricht noch einmal." };
  }
  if (job.binding && msg.to) {
    const { touchProactiveInbound } = await import("./proactive");
    await touchProactiveInbound(client, config, job.binding, msg.to, job.received_at);
  }
  if (msg.command === "button" && !job.research_parent) {
    if (msg.button?.startsWith("nudge-choice:")) {
      const { answerChoice } = await import("./nudge-choice");
      return answerChoice(client, config, { ...job, binding: job.binding }, msg);
    }
    if (msg.button?.startsWith("preference:")) {
      const { decidePreference } = await import("./preferences");
      return decidePreference(client, config, { ...job, binding: job.binding }, auth, msg);
    }
    if (msg.button?.startsWith("spoken-request:")) {
      const { decideRequest } = await import("./spoken-request");
      return decideRequest(client, config, { ...job, binding: job.binding }, auth, msg);
    }
    if (msg.button?.startsWith("daycare:")) {
      const { decideDaycare } = await import("./daycare");
      return decideDaycare(client, config, { ...job, binding: job.binding }, auth, msg);
    }
    if (msg.button?.startsWith("partner:")) {
      const { profilesAllowed } = await import("./family");
      if (!msg.context || msg.forwarded || msg.run || msg.part || msg.afterFile ||
          !auth.scopes.includes("tasks.read") || !profilesAllowed(job.binding, msg.to))
        return { private: true, text: "Diese Anfrage ist nicht verfügbar." };
      const { memoryStore } = await import("./memory");
      return memoryStore(client, config, { ...job, binding: job.binding }, auth)
        .handle({ kind: "familyRequest", action: "button", button: msg.button }, msg.to);
    }
  }
  const selection = msg.command === "text" ? captureSelection(msg.text) : undefined;
  if (selection) {
    const invalid = { private: true, text: "Bitte antworte direkt auf die aktuelle Vorschau mit „Als Vorgänge: 1, 2“ und gültigen Nummern. Ich habe nichts gespeichert." };
    if (!selection.length || !msg.context || !msg.messageId || msg.run || msg.forwarded || msg.part || msg.afterFile ||
        job.research_parent || !auth.scopes.includes("tasks.read") || !conversationalPilot(job.binding, msg.to)) return invalid;
    const { data, error } = await client.rpc("wa_agent_context", {
      job: job.id, claim: job.lease, reply_to: digest(config, "sent", msg.context),
    });
    const quotes = !error && data ? readCapture(config, job.binding, auth, data) : undefined;
    if (!quotes || selection.some(n => n > quotes.length)) return invalid;
    const { memoryStore } = await import("./memory");
    return memoryStore(client, config, { ...job, binding: job.binding }, auth).handle({
      kind: "cases", action: "selection", titles: selection.map(n => quotes[n - 1]),
    }, msg.to);
  }
  async function oneOff(input: string): Promise<Reply> {
    if (!auth || !job.binding || !auth.scopes.includes("tasks.read") || !conversationalPilot(job.binding, msg.to) ||
        !msg.messageId || msg.context || msg.run || msg.forwarded || msg.part || msg.afterFile || job.research_parent)
      return { private: true, text: "Bitte schick eine einzelne eigene Nachricht ohne Zitat." };
    if (privateNoteCommand(input) || caseCommand(input))
      return { private: true, text: "Ich habe keinen Eintrag gespeichert. Stell deine Frage bitte ohne Notiz- oder Vorgangsbefehl." };
    if (await getAiDataSharingStatus(auth.actor, client) !== "granted")
      return { private: true, text: "Für eine Antwort ohne Gedächtnis brauche ich deine KI-Einwilligung." };
    return isolatedReply(client, job, auth, input, temporaryAnswer);
  }
  const temporary = msg.command === "text" ? temporaryRequest(msg.text) : undefined;
  if (temporary !== undefined) return oneOff(temporary);
  const personal = msg.command==="text" && (privateNoteCommand(msg.text) ?? caseCommand(msg.text));
  if (personal) {
    if (!msg.messageId || msg.context || msg.run || msg.forwarded || msg.part || msg.afterFile || job.research_parent ||
        !auth.scopes.includes("tasks.read") || !conversationalPilot(job.binding,msg.to))
      return {private:true,text:personal.kind === "cases" ? "Bitte schick Vorgänge direkt als Text im verbundenen Chat." : "Bitte schreib mir private Notizen direkt im verbundenen Chat."};
    const { memoryStore } = await import("./memory");
    const answer = await memoryStore(client,config,{...job,binding:job.binding},auth).handle(personal,msg.to);
    if (!answer || personal.kind !== "cases" || personal.action !== "forgotten") return answer;
    const reads = channelTaskReads(client, { binding: job.binding, provider: "whatsapp", digest: job.subject });
    const tasks = await taskReview(reads, berlinDay());
    return { ...answer, conversational: true, text: tasks + "\n\n" + answer.text };
  }
  async function sortThoughts(input: string): Promise<Reply> {
    if (!auth || !job.binding || !auth.scopes.includes("tasks.read") || !conversationalPilot(job.binding, msg.to) ||
        !msg.messageId || msg.context || msg.run || msg.forwarded || msg.part || msg.afterFile || job.research_parent)
      return { private: true, text: "Bitte schick deine Gedanken direkt im verbundenen Chat." };
    if (await getAiDataSharingStatus(auth.actor, client) !== "granted")
      return { private: true, text: "Zum Sortieren brauche ich deine KI-Einwilligung in Ordilo." };
    let capture: string[] | undefined;
    const answer = await isolatedReply(client, job, auth, input, (actor, value, unavailable) =>
      capturePreview(actor, value, unavailable, rows => { capture = rows; }));
    return { ...answer, refs: capture ? {
      capture, visible: [], more: false, filter: { match: null, from: null, through: null },
    } : undefined };
  }
  const thoughts = msg.command === "text" ? captureRequest(msg.text) : undefined;
  if (thoughts !== undefined) return sortThoughts(thoughts);
  if (!job.research_parent) {
    const watch=await watchRequest(client,config,{...job,binding:job.binding},msg,auth.scopes.includes("tasks.read"));
    if (watch!==undefined) return watch;
    if (msg.command==="button" && msg.button?.startsWith("watch:"))
      return decideReminder(client,config,job,msg);
  }
  if (msg.button?.startsWith("learn:"))
    return decideWelcome(client,config,{...job,binding:job.binding},auth,msg);
  if (msg.command==="text" && msg.text.trim().toLowerCase()==="gedächtnis einrichten")
    return {private:true,text:"Frag mich mit „Automatisches Lernen“ nach deinen Freigaben."};
  if (msg.button?.startsWith("transcript:")) {
    const confirmed=await confirmTranscript(client,config,{...job,binding:job.binding},msg);
    return {private:true,text:confirmed?"Danke, dann prüfe ich die freigegebenen Angaben.":"Das Transkript lässt sich hier nicht mehr bestätigen."};
  }
  if (job.research_parent) {
    const { dialog } = await import("./dialog");
    return dialog(client, config, { ...job, binding: job.binding }, auth, msg);
  }
  const monitor = await monitorReply(client,config,{ ...job,binding:job.binding },auth,msg);
  if (monitor) return monitor;
  const activity = await activityReply(client, job, msg, auth.scopes);
  if (activity) return activity;
  const spokenWeek=!!msg.voice;
  if (msg.voice || msg.unsupported === "audio") {
    const privateReply = (text: string) => ({ private: true, text });
    if (!conversationalPilot(job.binding, msg.to) || !auth.scopes.includes("tasks.read")) {
      return privateReply("Sprachnachrichten sind hier noch nicht freigeschaltet. Schreib mir bitte kurz.");
    }
    if (!msg.voice) return privateReply("Nimm bitte direkt in WhatsApp eine Sprachnachricht auf.");
    const result = await transcribeNote(client, config, auth, msg.voice, async () => {
      const current = await authority(client, job);
      return current?.actor === auth.actor && current.family === auth.family;
    }, timing);
    if ("error" in result) return privateReply(result.error);
    if ("gaps" in result) {
      const { repairVoice, retryVoice } = await import("./voice-repair");
      if (msg.forwarded || msg.context || msg.part || msg.run || msg.afterFile || !msg.messageId ||
          (await getAiDataSharingStatus(auth.actor, client)) !== "granted") return privateReply(retryVoice);
      const current = await authority(client, job);
      if (current?.actor !== auth.actor || current.family !== auth.family || !current.scopes.includes("tasks.read"))
        return privateReply(retryVoice);
      const answer = await isolatedReply(client, job, auth, result.gaps, repairVoice);
      return { ...answer, personalLookup: true };
    }
    if (captureSelection(result.text)) return privateReply("Bitte wähle die Nummern direkt als Textantwort auf die Vorschau aus.");
    const once = temporaryRequest(result.text);
    if (once !== undefined) return oneOff(once);
    if (caseCommand(result.text)) return privateReply("Bitte schick Vorgänge direkt als Text.");
    if (privateNoteCommand(result.text)) return privateReply("Bitte schick private Notizen direkt als Text.");
    const spoken = captureRequest(result.text);
    if (spoken !== undefined) return sortThoughts(spoken);
    msg = { command: "text", text: routeTranscript(result.text), to: msg.to, context: msg.context, forwarded:msg.forwarded };
  }
  if (msg.command === "text" || msg.button?.startsWith("fw:")) {
    const { familyPlannerReply } = await import("./family-planner");
    const result = await familyPlannerReply(client,config,{...job,binding:job.binding},auth,msg,spokenWeek);
    if (result) return result;
  }
  const place = await placesReply(client, job, msg, auth.scopes);
  if (place) return place;
  const personalSource = await personalSourceReply(client, job, auth, msg);
  if (personalSource) return personalSource;
  if (msg.command === "text" && researchCommand(msg.text)) {
    const { dialog } = await import("./dialog");
    return dialog(client, config, { ...job, binding: job.binding }, auth, msg);
  }
  if (msg.command === "text" && !msg.part && !msg.afterFile && !msg.context && conversationalPilot(job.binding, msg.to)) {
    const result = await archiveSearch(client, { ...job, binding: job.binding }, auth, msg.text);
    if (result) return result;
  }
  if (msg.command === "text" && !msg.part && !msg.afterFile && !msg.context && !msg.forwarded && !msg.run && conversationalPilot(job.binding, msg.to)) {
    const { parseProactiveCommand, handleProactiveCommand } = await import("./proactive");
    const cmd = parseProactiveCommand(msg.text);
    if (cmd && cmd.kind !== "status" && cmd.enabled) {
      const { proposeSchedule } = await import("./preferences");
      return proposeSchedule(client, config, { ...job, binding: job.binding }, auth, msg, cmd, undefined, spokenWeek);
    }
    if (cmd) return handleProactiveCommand(client, config, job.binding, msg.to, job.received_at, cmd);
  }
  if (msg.command === "text" && !msg.part && !msg.afterFile &&
      /^(?:meine freigaben|was darfst du|berechtigungen)[?!.]?$/iu.test(msg.text)) {
    return { private: true, permissionStatus: true, text: "" };
  }
  if (msg.command === "text" && !msg.part && !msg.afterFile) {
    const explicit = documentRequest(msg.text);
    if (explicit && !extendedPilot(job.binding, msg.to)) return info("Dokumente sind hier nicht freigegeben.");
    if (explicit || (msg.context && documentRequest(msg.text, true) && extendedPilot(job.binding, msg.to))) {
      const result = await fileDialog(client, config, { ...job, binding: job.binding }, auth, msg);
      if (explicit) return result ?? info("Bitte antworte direkt auf die Ablagebestätigung.");
      if (result !== undefined) return result;
    }
  }
  const writableCalendar = calendarWrites(job.binding, msg.to, auth.scopes);
  if (writableCalendar) {
    const { calendarAction } = await import("./calendar-actions");
    const result = await calendarAction(client, config, job, msg, auth.family);
    if (result) return result;
  }
  if (msg.command === "text" && !msg.part && !msg.afterFile && calendarPrefix.test(msg.text) &&
      !(writableCalendar && hasCalendarTask(msg.text))) {
    return { private: true, text: "Ich habe keinen Termin geändert. Prüfe „Meine Freigaben“ oder nenne Titel und Datum, etwa „Termin Schulfest morgen“. Ohne Uhrzeit schlage ich den ganzen Tag vor." };
  }
  if (msg.unsupported === "file" && extendedPilot(job.binding, msg.to)) {
    return { private: true, text: "Schick mir bitte ein PDF, JPG oder PNG mit höchstens 4 MB." };
  }
  if (msg.command === "button" && msg.button?.startsWith("remind:") && conversationalPilot(job.binding, msg.to)) {
    return decideReminder(client, config, job, msg);
  }
  if (extendedPilot(job.binding, msg.to) && !msg.part) {
    const response = await fileDialog(client, config, { ...job, binding: job.binding }, auth, msg);
    if (response !== undefined) return response;
  }
  if (msg.command === "button" && msg.button?.startsWith("holiday:"))
    return await holidays(client, config, { ...job, binding: job.binding }, auth, msg) ?? null;
  if (!/^offene aufgaben[?!.]?$/i.test(msg.text)) {
    const { dialog } = await import("./dialog");
    const { sequenceReader } = await import("./fragments");
    let receipt: Promise<void> | undefined;
    const response = await dialog(client, config, { ...job, binding: job.binding }, auth, msg, undefined, false, spokenWeek,
      !spokenWeek && !spokenRequest(msg) ? sequenceReader(client, config, job, msg, auth.actor,
        id => { receipt = acknowledge(config, id, undefined, false); }) : undefined);
    await receipt;
    return response;
  }
  if (!auth.scopes.includes("tasks.read")) return info("Bitte erlaube in Ordilo zuerst das Lesen von Aufgaben.");
  const result = await channelTaskReads(client, {
    binding: job.binding, provider: "whatsapp", digest: job.subject,
  }).list({ status: "open", limit: 8 });
  if (result.error) throw new Error("Read failed");
  const tasks = taskSummarySchema.array().parse(result.tasks);
  if (whatsappPilot(job.binding)) {
    const refs = { visible: tasks, more: !!result.nextOffset, filter: { match: null, from: null, through: null } };
    const assignees = tasks.length
      ? await loadTaskAssignees(client, auth.family, tasks.map(t => t.id))
      : undefined;
    // Keep the task positions usable independently of the earlier thread.
    let interrupted;
    if (conversationalPilot(job.binding, msg.to) && !msg.context && !msg.forwarded &&
        !msg.part && !msg.afterFile && !msg.run && !msg.voice) {
      const row = await client.rpc("wa_agent_context", { job: job.id, claim: job.lease });
      if (!row.error && row.data)
        interrupted = resumeAfterLookup(config, job.binding, auth, row.data, job.received_at);
    }
    return { text: renderList(refs, job.received_at, "compact", assignees), private: true, refs: { ...refs, interrupted } };
  }
  const lines = tasks.map(t => "• " + t.title.replace(/\s+/g, " ").slice(0, 200) +
    (t.due_date ? " · " + t.due_date.split("-").reverse().join(".") : ""));
  if (result.nextOffset) lines.push("Weitere Aufgaben findest du in Ordilo.");
  return { text: lines.join("\n") || "Ihr habt keine offenen Aufgaben.", private: true };
}

// Graph errors can echo the recipient, message or credentials. Only allow numeric codes.
const graphCode = z.number().int().nonnegative().max(9999999).optional().catch(undefined);
const graphFailure = z.object({ error: z.object({ code: graphCode, error_subcode: graphCode }) });
const graphSuccess = z.object({ messages: z.array(z.object({ id: z.string() })).min(1) });

// queued_at is assigned by the database on initial enqueue. Never derive
// latency from the phone's clock, or count a missing clock as a fast sample.
function queueAge(queued?: string | null) {
  const ms = Date.now() - Date.parse(queued ?? "");
  return Number.isFinite(ms) && ms >= 0 ? ms : undefined;
}

// Mark an inbound message or the last one joined to it, which covers the
// earlier ones. A receipt must never retry the user action.
async function acknowledge(config: Config, messageId: string, queued?: string | null, typing = true) {
  try {
    const response = await fetch(`https://graph.facebook.com/${config.version}/${config.phoneId}/messages`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(1800),
      headers: { Authorization: "Bearer " + config.access, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", status: "read",
        message_id: messageId, ...(typing && { typing_indicator: { type: "text" } }) }),
    });
    // A joined receipt is no latency sample.
    if (!typing) console.info("whatsapp.ack_joined", { status: response.status });
    else console.info("whatsapp.ack", { status: response.status, queueToAckMs: response.ok ? queueAge(queued) : undefined });
  } catch {
    console.warn("whatsapp.ack_failed", { stage: typing ? "receipt" : "joined" });
  }
}

export async function deliverWhatsAppMessage(
  config: Config,
  to: string,
  response: Reply,
  attempt?: number,
  deliveryTicket?: string,
): Promise<{ ok: true; sentDigest: string } | { ok: false; outsideWindow: boolean; uncertain?: boolean }> {
  let status: number | null = null;
  try {
    const messagePayload = response.spokenId && !response.buttons && !response.template
      ? { type: "audio", audio: { id: response.spokenId } }
      : response.template
      ? {
          type: "template",
          template: {
            name: response.template.name,
            language: { code: response.template.language },
            ...(response.template.params.length
              ? {
                  components: [{
                    type: "body",
                    parameters: response.template.params.map(text => ({ type: "text", text })),
                  }],
                }
              : {}),
          },
        }
      : response.buttons
        ? {
            type: "interactive",
            interactive: {
              type: "button",
              body: { text: response.text },
              action: { buttons: response.buttons.map(reply => ({ type: "reply", reply })) },
            },
          }
        : { type: "text", text: { body: response.text, preview_url: false } };

    const result = await fetch(`https://graph.facebook.com/${config.version}/${config.phoneId}/messages`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { Authorization: "Bearer " + config.access, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, ...messagePayload, biz_opaque_callback_data: deliveryTicket }),
    });
    status = result.status;
    const body: unknown = await result.json().catch((err: unknown) => {
      if (err instanceof SyntaxError) return null;
      throw err;
    });
    if (!result.ok) {
      const error = graphFailure.safeParse(body).data?.error;
      console.warn("whatsapp.delivery_failed", {
        reason: "rejected", status, attempt, code: error?.code, subcode: error?.error_subcode,
      });
      return { ok: false, outsideWindow: error?.code === 131047, uncertain: status === 408 || status >= 500 };
    }
    const data = graphSuccess.safeParse(body);
    if (!data.success) {
      console.warn("whatsapp.delivery_failed", { reason: "invalid_response", status, attempt });
      return { ok: false, outsideWindow: false, uncertain: true };
    }
    return { ok: true, sentDigest: digest(config, "sent", data.data.messages[0].id) };
  } catch (err) {
    const reason = err instanceof Error && err.name === "TimeoutError" ? "timeout" : "network";
    console.warn("whatsapp.delivery_failed", { reason, status, attempt });
    return { ok: false, outsideWindow: false, uncertain: true };
  }
}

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
  if (captureSelection(transcript ?? msg.text ?? "")) return false;
  if (captureRequest(transcript ?? msg.text ?? "") !== undefined) return false;
  if (response.personalLookup || response.fileSearch || response.deferred || response.archiveDoc) return false;
  if (msg.command !== "text" && !(msg.voice && transcript)) return false;
  if (response.buttons && msg.voice && process.env.ORDILO_AGENT_VOICE_CONFIRM === "1") return false;
  return true;
}

async function processJob(client: Backend, config: Config, job: Job) {
  async function drop(reason:
    | "personal_revision" | "family_revision" | "family_graph" | "plan_guard" | "consent"
    | "recipient" | "authorization" | "expired" | "file_access" | "archive" | "deadline"
    | "watch_disabled" | "briefing" | "quiet" | "research_disabled" | "calendar_disabled" | "pilot_disabled"
  ) {
    await finish("dead");
    console.info("whatsapp.reply_dropped", { reason, phase: job.phase });
  }
  async function finish(outcome: string, content?: string) {
    const { data, error } = await client.rpc("wa_finish", { job: job.id, claim: job.lease, outcome, content });
    if (error || data !== true) throw new Error("Checkpoint failed");
  }
  try {
    const payload = open(config, job.phase + ":" + job.event_key, job.payload);
    if (job.phase === "inbox") {
      const msg = inbound.parse(payload);
      if (digest(config, "sender", msg.to) !== job.subject) return drop("recipient");
      const auth = await authority(client, job);
      if (msg.afterFile) {
        const enabled = msg.failureOnly ? extendedPilot : conversationalPilot;
        if (!job.binding || !auth || !enabled(job.binding, msg.to)) return drop("file_access");
        const access = await client.rpc("wa_file_access", { job: job.id, claim: job.lease, doc: msg.afterFile });
        if (access.error) throw Error("Follow-up check failed");
        if (!access.data) return drop("file_access");
        if (msg.failureOnly) {
          const status = await client.from("documents").select("status").eq("id", msg.afterFile)
            .eq("family_id", auth.family).eq("uploaded_by", auth.actor).maybeSingle().throwOnError();
          if (status.data?.status !== "failed") return drop("file_access");
        }
      }
      // Keep the public story out of family memory, even on an already linked number.
      if (!msg.afterFile && !msg.part && !job.research_parent && (msg.command === "text" || msg.command === "button")) {
        const story = weekReply(msg.text, msg.button);
        if (story) return finish("outbox", seal(config, "outbox:" + job.event_key, { ...story, to: msg.to }));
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
      let [response] = await Promise.all([reply(config, client, job, request, auth, timing, routeTranscript), receipt]);
      await measurement;
      if (!response) return; // A split or memory edit already checkpointed the job.
      if (spoken && auth && (spoken !== "Weiter" || response.weekVersion)) {
        const audioReply = forSpeech(response);
        const spokenId = await spokenMedia(client, config, job, auth, msg.to, audioReply);
        if (spokenId) response = { ...audioReply, spokenId, expires: new Date(Math.min(
          response.expires ? Date.parse(response.expires) : Infinity, Date.now()+120000)).toISOString() };
      }
      if (!spoken && auth && job.binding && shouldStageLearning(job, msg, response, transcript)) {
        try {
          if (!msg.voice || (transcript && (process.env.ORDILO_AGENT_VOICE_CONFIRM !== "1" || response.text.length+transcript.length<900))) {
            const button=await stageLearning(client,config,{...job,binding:job.binding},auth,msg,transcript, initial => {
              if (response?.conversational && !response.memoryRevision && !response.contextRevision)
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
      const original=response;
      if (auth && job.binding && !job.research_parent && !msg.fragmentCount && !response.personalLookup && learningFeatureEnabled(job.binding)) {
        try {
          const proposed = {...response};
          let timer: ReturnType<typeof setTimeout> | undefined;
          try {
            await Promise.race([
              welcome(client,config,{...job,binding:job.binding},auth,msg,proposed),
              new Promise<never>((_,reject)=>{ timer=setTimeout(()=>reject(new Error("Welcome timeout")),1500); }),
            ]);
            response=proposed;
          } finally { clearTimeout(timer); }
        } catch { console.warn("whatsapp.welcome_unavailable"); }
      }
      const { refs, ...output } = response;
      if (refs?.familyFocus && auth && job.binding && !msg.context && !msg.part &&
          !output.buttons && !output.fileSearch && !output.calendarRead && output.familyRevision && output.conversational) {
        const { data,error } = await client.rpc("wa_agent_context",{job:job.id,claim:job.lease});
        const history = !error && data ? readContext(config,job.binding,auth,data) : undefined;
        const prior = history?.familyFocus;
        // Never re-send the source of a locally learned fact on a follow-up.
        if (!msg.forwarded && !msg.afterFile && !msg.run && !job.research_parent && !refs.exchange)
          refs.exchange = interruptedExchange(history?.exchange ?? history?.interrupted,refs.familyFocus,job.received_at);
        const fingerprint = digest(config,"family-answer",dialogueIdentity(refs.familyFocus,output.text));
        const turn = familyDialogue(output.text,refs.familyFocus,fingerprint,prior,Date.now());
        refs.familyFocus = turn.next;
        // Only shorten the German local reader’s own output.
        if (!refs.familyFocus.language || /^de(?:-|$)/i.test(refs.familyFocus.language)) output.text = turn.text;
      }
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
          if (!prior) return finish("outbox",fallback);
          const retry=await client.rpc("wa_agent_outbox",{
            job:job.id,claim:job.lease,actor:auth.actor,family:auth.family,content:fallback,
            sealed:storeContext(config,job.binding,job.event_key,auth,prior),
          });
          if (!retry.error && retry.data) return;
        }
        if (error || !data) throw new Error("Context checkpoint failed");
        return;
      }
      return finish("outbox", content);
    }
    const output = outbound.parse(payload);
    const recipient=output.private ? await authority(client,job) : undefined;
    if (digest(config, "sender", output.to) !== job.subject) return drop("recipient");
    if (output.private && !recipient) return drop("authorization");
    if (Date.now() >= Date.parse(job.received_at) + 86400000 - 10000) return drop("expired");
    if (output.expires && Date.parse(output.expires) <= Date.now()) return drop("expired");
    if (output.placeLookup && (!output.private || !output.personalLookup || !output.expires ||
        !await placesAllowed(client, job, output.to))) return drop("authorization");
    if (output.sourceRead && (!output.private || !output.personalLookup || !output.expires ||
        !await sourceStillLinked(client, job, output.to, output.sourceRead))) return drop("authorization");
    if (output.partnerNotice) {
      if (!job.binding || !recipient?.scopes.includes("tasks.read")) return drop("authorization");
      const consent = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
      if (consent.error) throw Error("Consent unavailable");
      if (!consent.data) return drop("consent");
      const { deliveryStatus, statusText } = await import("./partner");
      const { ticket, name } = output.partnerNotice;
      output.text += "\n" + await deliveryStatus(client, ticket, job.binding, name).catch(() => statusText(null, name));
    }
    if (output.permissionStatus) {
      const current = await authority(client, job);
      if (!job.binding || !current) return drop("authorization");
      const consent = (await getAiDataSharingStatus(current.actor, client)) === "granted";
      output.text = permissions(job.binding, output.to, current.scopes, consent);
    }
    if (output.learnedPlan && (!job.binding || !learningFeatureEnabled(job.binding) || !output.familyRevision || (!output.memoryRevision && !output.familyMemoryRevision) || !output.expires || !Number.isFinite(Date.parse(output.expires)))) return drop("plan_guard");
    if (output.watch && (!job.binding || !watchesEnabled(job.binding,output.to))) return drop("watch_disabled");
    if (output.briefing) {
      const current = await authority(client, job);
      if (!job.binding || !current?.scopes.includes("tasks.read") || !output.reminder || !output.deferred ||
          !output.expires || !conversationalPilot(job.binding, output.to)) return drop("briefing");
      const { dailyBriefing } = await import("@/lib/agent/briefing");
      const { briefingCalendar } = await import("@/lib/agent/availability");
      const { memoryStore } = await import("./memory");
      const routines = await memoryStore(client, config, { ...job, binding: job.binding }, current).routines(output.briefing, output.to);
      const calendarRead = calendarReadEnabled(job.binding);
      const dayCal = calendarRead ? () => briefingCalendar(client, current.family, output.briefing!) : undefined;
      const channel = { provider: "whatsapp" as const, binding: job.binding, digest: job.subject };
      const reads=channelTaskReads(client,channel);
      if (output.watch) {
        const { watchHint }=await import("@/lib/agent/watch");
        const hint=await watchHint(output.briefing,reads,routines.items,new Date(output.expires),dayCal);
        console.info("whatsapp.watch",{outcome:hint?"conflict":"quiet"});
        if (!hint) return drop("quiet");
        output.text=hint;
      } else {
        const briefing=await dailyBriefing(
          output.briefing,reads,routines.items,dayCal,false,new Date(),routines.preferences,
          { birthdays: routines.birthdays, plans: routines.plans, resolveTaskAssignees: taskIds => loadTaskAssignees(client, current.family, taskIds) },
        );
        output.text=briefing.text;
        try {
          const {weekBriefing}=await import("./family-planner");
          const extra=await weekBriefing(client,{...job,binding:job.binding},current,output.to,output.briefing,calendarRead);
          if(extra && output.text.length+extra.text.length<4000){
            output.text+="\n\n"+extra.text;
            output.weekVersion=extra.weekVersion;
          }
        } catch { /* Optional family meals must not block an existing briefing. */ }
      }
      output.conversational = true;
      output.calendarRead = calendarRead;
      output.familyRevision = routines.familyRevision;
      output.memoryRevision = routines.revision;
      output.familyMemoryRevision = routines.familyMemoryRevision;
      output.contextRevision = routines.contextRevision;
    }
    if (job.research_parent && (!job.binding || !conversationalPilot(job.binding, output.to) ||
        !webSearchEnabled())) return drop("research_disabled");
    if (output.spokenId && (!recipient?.scopes.includes("tasks.read") || !output.expires ||
        !await speechAllowed(client, job, output.to))) return drop("authorization");
    if (output.weekPass) {
      if(!job.binding||!recipient?.scopes.includes("tasks.propose")||!output.personalLookup||!output.expires||
        !conversationalPilot(job.binding,output.to))return drop("authorization");
      const {managePass}=await import("@/lib/week/links");
      const status=await managePass(client,{family:recipient.family,actor:recipient.actor,channel:{job:job.id,claim:job.lease}},"status",output.weekPass).catch(()=>null);
      if(!status?.active)return drop("authorization");
    }
    if (output.weekVersion) {
      const {currentWeek}=await import("./family-planner");
      if (!recipient || !job.binding || !await currentWeek(client,{...job,binding:job.binding},recipient,output))
        return drop("authorization");
    }
    if (output.monitorRevision) {
      if (!job.binding || !recipient || !output.personalLookup || !output.expires ||
          !conversationalPilot(job.binding,output.to)) return drop("authorization");
      const check = await client.rpc("wa_monitor", { p_op:"valid", p_binding:job.binding, p_actor:recipient.actor,
        p_job:job.id, p_claim:job.lease, p_version:output.monitorRevision });
      if (check.error || check.data?.revision !== output.monitorRevision) return drop("authorization");
    }
    if (output.activityRead) {
      if (!job.binding || !output.personalLookup || !output.private || !output.expires ||
          !conversationalPilot(job.binding, output.to)) return drop("authorization");
      const check = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
      if (check.error) throw Error("Consent unavailable");
      if (!check.data) return drop("consent");
    }
    if (output.calendarRead && (!job.binding || !calendarReadEnabled(job.binding))) return drop("calendar_disabled");
    if (output.calendarWrite) {
      if (!job.binding || !calendarWriteFeatureEnabled(job.binding) ||
          !conversationalPilot(job.binding, output.to)) return drop("calendar_disabled");
      const consent = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
      if (consent.error) throw Error("Consent unavailable");
      if (!consent.data) return drop("consent");
    }
    if (output.conversational || output.memoryRevision || output.familyMemoryRevision) {
      if (!job.binding || !(output.conversational ? conversationalPilot(job.binding, output.to) : whatsappPilot(job.binding))) return drop("pilot_disabled");
      const consent = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
      if (consent.error) throw Error("Consent unavailable");
      if (!consent.data) return drop("consent");
      const useContextRev = !output.learnedPlan && output.contextRevision !== undefined && consent.data.context_revision !== undefined;
      const liveRev = useContextRev ? (consent.data.context_revision ?? null) : (consent.data.revision ?? null);
      const expectedRev = useContextRev ? (output.contextRevision ?? null) : (output.memoryRevision ?? null);
      // Staging the first message can create an empty personal row after planning.
      // Accept only this job's exact ciphertext, never another writer's initialization.
      const initializedHere = expectedRev === null && !!output.initialMemoryDigest &&
        !!consent.data.revision && consent.data.context_revision == null && !!consent.data.sealed &&
        digest(config, "initial-memory", consent.data.sealed) === output.initialMemoryDigest;
      if (liveRev !== expectedRev && !initializedHere) return drop("personal_revision");
      // Context revisions survive automatic learning. Content revisions do not.
      if (output.familyMemoryRevision && consent.data.family_revision !== output.familyMemoryRevision)
        return drop("family_revision");
    }
    if ((output.deferred || output.fileSearch) && (!job.binding || !conversationalPilot(job.binding, output.to))) return drop("pilot_disabled");
    if (output.familyRevision) {
      if (!job.binding || !output.conversational) return drop("family_graph");
      const current = await authority(client, job);
      if (!current || (await loadFamily(client,config,job.binding,output.to,current))?.revision !== output.familyRevision)
        return drop("family_graph");
    }
    if (output.archiveMember && (!output.archiveDoc || !output.familyRevision || !output.calendarRead || !output.fileSearch))
      return drop("archive");
    if (output.archiveDoc) {
      const current = await authority(client, job);
      if (!current || !job.binding || !await archiveAllowed(client, { ...job, binding: job.binding }, current,
        output.archiveDoc, output.text, output.archiveMember)) return drop("archive");
      if (!output.archiveMember) output.text += "\nIm Familienarchiv öffnen https://ordilo.de/dokumente?doc=" + output.archiveDoc;
    }
    if (output.statusFile) {
      const status = await client.rpc("wa_file_status_allowed", { job: job.id, claim: job.lease, doc: output.statusFile });
      if (status.error) throw Error("File status check failed");
      if (!status.data) return drop("file_access");
    }
    if (output.fileRef) {
      if (!job.binding || !extendedPilot(job.binding, output.to)) return drop("file_access");
      const { data, error } = await client.rpc("wa_file_access", { job: job.id, claim: job.lease, doc: output.fileRef });
      if (error) throw new Error("File check failed");
      if (!data) return drop("file_access");
    }
    let reminderDue = 0;
    if (output.reminder) {
      const deadline = await client.rpc("wa_reminder_deadline", { job: job.id, claim: job.lease });
      if (deadline.error) throw Error("Reminder check failed");
      reminderDue = Date.parse(deadline.data ?? "");
      if (!(reminderDue > Date.now())) return drop("deadline");
    }
    if (output.watch && output.briefing && !watchDispatch(new Date())) return drop("deadline");
    if (output.proposedSlot && output.buttons && recipient && job.binding && watchesEnabled(job.binding,output.to)) {
      const hint=await proposalHint(client,config,{...job,binding:job.binding},recipient,output.to,output.proposedSlot);
      if (output.expires && Date.parse(output.expires)<=Date.now()) return drop("expired");
      if (hint && output.text.length+hint.length+2<=1024) {
        output.text=hint+"\n\n"+output.text;
        console.info("whatsapp.proposal_hint",{outcome:"included"});
      }
    }
    if (output.expires && Date.parse(output.expires) <= Date.now()) return drop("expired");
    const delivery = await deliverWhatsAppMessage(config, output.to, output, job.attempts);
    // A lost checkpoint response may hide a committed write. Only repeat
    // the same terminal checkpoint with the same lease, never the Meta POST.
    async function terminal(outcome: "sent" | "dead", receipt?: string) {
      const args = { job: job.id, claim: job.lease, outcome, content: receipt };
      let result;
      try {
        result = await client.rpc("wa_finish", args);
      } catch {
        return finish(outcome, receipt);
      }
      if (result.error) return finish(outcome, receipt);
      if (result.data !== true) throw Error("Lost delivery lease");
    }
    if (!delivery.ok) {
      if (delivery.uncertain || delivery.outsideWindow) {
        console.info("whatsapp.reply_dropped", {
          phase: job.phase, reason: delivery.uncertain ? "delivery_unknown" : "outside_window",
        });
        return terminal("dead");
      }
      return finish("retry");
    }
    // A delayed confirmation can land inside the dispatch window. Wake only
    // after its sent checkpoint, never replay the acknowledgement on failure.
    return terminal("sent", delivery.sentDigest).then(() => output.reminder && !output.buttons && !output.expires &&
      reminderDue <= Date.now() + 30000 ? "wake" as const : undefined);
  } catch {
    console.warn("whatsapp.queue_failed", { stage: "process", phase: job.phase, attempt: job.attempts });
    return finish("retry");
  }
}

export async function drainWhatsApp(client: Backend, remindersOnly = false) {
  const config = whatsappConfig();
  if (!config) return;
  for (let i = 0; i < 12; i++) {
    let job: Job | undefined;
    try {
      const { data, error } = await client.rpc(remindersOnly ? "wa_claim_reminder" : "wa_claim_job", {});
      if (error) throw Error("Claim failed");
      if (!data) {
        // Completing a staged turn can unblock a follow-up that already arrived.
        if (!remindersOnly && await runLearning(client, config)) continue;
        return;
      }
      job = jobSchema.parse(data);
      const start = Date.now();
      const result = await processJob(client, config, job);
      if (result === "wake" && !remindersOnly) {
        const released = await client.rpc("wa_release_reminders", {});
        if (released.error) throw Error("Reminder release failed");
        await drainWhatsApp(client, true);
      }
      console.info("whatsapp.job_processed", { phase: job.phase, attempt: job.attempts, ms: Date.now() - start });
    } catch {
      // The database lease handles recovery. Never log the payload or RPC error.
      console.warn("whatsapp.queue_failed", job
        ? { stage: "checkpoint", phase: job.phase, attempt: job.attempts }
        : { stage: "claim" });
      break;
    }
  }
  // Delivery has priority. Failed learning jobs never retry a response.
  if (!remindersOnly) await runLearning(client,config);
}
