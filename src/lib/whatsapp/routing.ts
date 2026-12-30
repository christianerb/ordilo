import "server-only";
import { captureRequest, captureSelection } from "@/lib/agent/capture";
import { hasCalendarTask } from "@/lib/agent/calendar-request";
import { conversationalPilot, extendedPilot } from "@/lib/agent/capabilities";
import { caseCommand } from "@/lib/agent/cases";
import { documentRequest } from "@/lib/agent/document-plan";
import { privateNoteCommand } from "@/lib/agent/private-notes";
import { temporaryRequest } from "@/lib/agent/temporary";
import { activityReply } from "./activity";
import { researchCommand } from "./background";
import { buttonHandler } from "./buttons";
import type { Config } from "./config";
import { acknowledge } from "./delivery";
import { fileDialog } from "./documents";
import { whatsappHelp } from "./help";
import { holidays } from "./holidays";
import type { Access, Backend, Job } from "./job";
import { confirmTranscript } from "./learning";
import type { Inbound, Reply } from "./messages";
import { openTasks } from "./open-tasks";
import { calendarPrefix, calendarWrites } from "./permissions";
import { personalSourceReply } from "./personal-sources";
import { placesReply } from "./places";
import { privateRequests } from "./private-requests";
import { decideReminder, watchRequest } from "./reminders";
import { archiveSearch } from "./selected-archive";
import { spokenRequest } from "./spoken";
import type { VoiceTiming } from "./voice";
import { readVoiceNote } from "./voice-note";
import { monitorReply } from "./web-monitor";
import { greeting, settingsUrl } from "./week";
import { decideWelcome } from "./welcome";

// Local commands, buttons and direct reads come first, the conversation last.
// The order decides which reader sees a message, so keep it stable.
export async function route(config: Config, client: Backend, job: Job, msg: Inbound, auth: Access | undefined,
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
  const linked = { ...job, binding: job.binding };
  if (msg.command === "button" && !job.research_parent) {
    const decide = buttonHandler(msg.button);
    if (decide) return decide(client, config, linked, auth, msg);
  }
  const requests = privateRequests(client, config, linked, auth, msg);
  const selection = msg.command === "text" ? captureSelection(msg.text) : undefined;
  if (selection) return requests.selectThoughts(selection);
  const temporary = msg.command === "text" ? temporaryRequest(msg.text) : undefined;
  if (temporary !== undefined) return requests.oneOff(temporary);
  const personal = msg.command==="text" && (privateNoteCommand(msg.text) ?? caseCommand(msg.text));
  if (personal) return requests.notes(personal);
  const thoughts = msg.command === "text" ? captureRequest(msg.text) : undefined;
  if (thoughts !== undefined) return requests.sortThoughts(thoughts);
  if (!job.research_parent) {
    const watch=await watchRequest(client,config,linked,msg,auth.scopes.includes("tasks.read"));
    if (watch!==undefined) return watch;
    if (msg.command==="button" && msg.button?.startsWith("watch:"))
      return decideReminder(client,config,job,msg);
  }
  if (msg.button?.startsWith("learn:"))
    return decideWelcome(client,config,linked,auth,msg);
  if (msg.command==="text" && msg.text.trim().toLowerCase()==="gedächtnis einrichten")
    return {private:true,text:"Frag mich mit „Automatisches Lernen“ nach deinen Freigaben."};
  if (msg.button?.startsWith("transcript:")) {
    const confirmed=await confirmTranscript(client,config,linked,msg);
    return {private:true,text:confirmed?"Danke, dann prüfe ich die freigegebenen Angaben.":"Das Transkript lässt sich hier nicht mehr bestätigen."};
  }
  if (job.research_parent) {
    const { dialog } = await import("./dialog");
    return dialog(client, config, linked, auth, msg);
  }
  const monitor = await monitorReply(client,config,linked,auth,msg);
  if (monitor) return monitor;
  const activity = await activityReply(client, job, msg, auth.scopes);
  if (activity) return activity;
  const spokenWeek=!!msg.voice;
  if (msg.voice || msg.unsupported === "audio") {
    const note = await readVoiceNote(client, config, linked, auth, msg, requests, timing, routeTranscript);
    if ("reply" in note) return note.reply;
    msg = note.msg;
  }
  if (msg.command === "text" || msg.button?.startsWith("fw:")) {
    const { familyPlannerReply } = await import("./family-planner");
    const result = await familyPlannerReply(client,config,linked,auth,msg,spokenWeek);
    if (result) return result;
  }
  const place = await placesReply(client, job, msg, auth.scopes);
  if (place) return place;
  const personalSource = await personalSourceReply(client, job, auth, msg);
  if (personalSource) return personalSource;
  if (msg.command === "text" && researchCommand(msg.text)) {
    const { dialog } = await import("./dialog");
    return dialog(client, config, linked, auth, msg);
  }
  if (msg.command === "text" && !msg.part && !msg.afterFile && !msg.context && conversationalPilot(job.binding, msg.to)) {
    const result = await archiveSearch(client, linked, auth, msg.text);
    if (result) return result;
  }
  if (msg.command === "text" && !msg.part && !msg.afterFile && !msg.context && !msg.forwarded && !msg.run && conversationalPilot(job.binding, msg.to)) {
    const { parseProactiveCommand, handleProactiveCommand } = await import("./proactive");
    const cmd = parseProactiveCommand(msg.text);
    if (cmd && cmd.kind !== "status" && cmd.enabled) {
      const { proposeSchedule } = await import("./preferences");
      return proposeSchedule(client, config, linked, auth, msg, cmd, undefined, spokenWeek);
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
      const result = await fileDialog(client, config, linked, auth, msg);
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
    const response = await fileDialog(client, config, linked, auth, msg);
    if (response !== undefined) return response;
  }
  if (msg.command === "button" && msg.button?.startsWith("holiday:"))
    return await holidays(client, config, linked, auth, msg) ?? null;
  if (!/^offene aufgaben[?!.]?$/i.test(msg.text)) {
    const { dialog } = await import("./dialog");
    const { sequenceReader } = await import("./fragments");
    let receipt: Promise<void> | undefined;
    const response = await dialog(client, config, linked, auth, msg, undefined, false, spokenWeek,
      !spokenWeek && !spokenRequest(msg) ? sequenceReader(client, config, job, msg, auth.actor,
        id => { receipt = acknowledge(config, id, undefined, false); }) : undefined);
    await receipt;
    return response;
  }
  return openTasks(client, config, linked, auth, msg);
}
