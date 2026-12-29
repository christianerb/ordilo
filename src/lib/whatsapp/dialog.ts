import "server-only";
import { z } from "zod";
import type { createClient } from "@/lib/supabase/admin";
import { hasAiDataSharingConsent } from "@/lib/ai/consent";
import { DAILY_MESSAGE_LIMIT } from "@/lib/ai/rate-limit";
import { directReply } from "@/lib/agent/replies";
import { PlanningError } from "@/lib/agent/run";
import { webSearchEnabled } from "@/lib/agent/capabilities";
import { billingEntitlementsEnabled, releaseMonthlyUsage, reserveMonthlyUsage } from "@/lib/billing/quota";
import { researchJob } from "./background";
import { digest, open, type Config } from "./config";
import { decideTask } from "./dialog-decision";
import { aboutPerson, localFamily } from "./dialog-family";
import { memoryRequest } from "./dialog-memory";
import { paused } from "./dialog-paused";
import { pilot } from "./dialog-pilot";
import { proposals } from "./dialog-proposals";
import { socialMoment } from "./dialog-social";
import { taskIntent } from "./dialog-tasks";
import { dialogTurn, reply, stale, type DialogAuth, type DialogJob, type DialogOptions } from "./dialog-turn";
import { understand } from "./intent";
import type { Inbound, Reply } from "./messages";
import { calendarWrites } from "./permissions";

export async function dialog(client: ReturnType<typeof createClient>, config: Config, job: DialogJob,
  auth: DialogAuth, msg: Inbound,
  fileTask?: { title: string; due_date: string }, unlinkedFileQuestion = false, transcribed = false,
  refresh?: DialogOptions["refresh"]): Promise<Reply | null> {
  const turn = dialogTurn(client, config, job, auth, msg, { unlinkedFileQuestion, transcribed, refresh });
  const { enabled, conversational, propose, lease, control, shortAck, legacyButtons, buttonHint } = turn;
  if (msg.command === "button") return decideTask(turn);
  const cards = proposals(turn);
  if (job.proposal_id) return cards.prepare({});
  if (msg.command !== "text") return reply("Bitte schreib eine kurze Nachricht zu einer Aufgabe.");
  // The document reader has already checked consent and reserved this job.
  // A second reservation for the same job would be refused.
  if (fileTask) {
    if (!enabled || !conversational || !propose || !msg.context) return stale;
    return cards.prepare({ action: "tasks.create", values: fileTask });
  }
  const buttonOnlyWord = legacyButtons && /^(abbrechen|bestätigen)[.!]?$/i.test(msg.text);
  if (buttonOnlyWord || (shortAck && (!enabled || !conversational || !!msg.context))) return reply(buttonHint);
  if (msg.part?.action === "calendar.create") {
    if (!msg.partAccess?.propose || !calendarWrites(job.binding, msg.to, auth.scopes) ||
        job.research_parent || msg.forwarded || msg.context || msg.run || msg.afterFile ||
        !await hasAiDataSharingConsent(auth.actor, client)) return stale;
    return cards.offerCalendar(msg.part.event, msg.part.taskSource);
  }
  if (control && (!conversational || !enabled || msg.part || msg.context ||
      (control === "start" && !webSearchEnabled()))) {
    return reply("Die Hintergrundrecherche ist für diese Nachricht nicht verfügbar.");
  }
  if (job.research_parent) {
    if (!conversational || !enabled || !webSearchEnabled() || msg.context || msg.part ||
        control !== "start" || !await hasAiDataSharingConsent(auth.actor, client)) return stale;
    return pilot(turn);
  }
  if (control === "cancel" || control === "status") return researchJob(client, config, job, msg.to, msg.text, control);
  let intent = msg.part;
  if (intent && enabled) {
    if (!await hasAiDataSharingConsent(auth.actor, client)) return stale;
    return pilot(turn);
  }
  if (intent && intent.purpose) return stale;
  if (!intent) {
    if (!await hasAiDataSharingConsent(auth.actor, client)) {
      return reply("Für freie Texte braucht Ordilo deine KI-Einwilligung. „Offene Aufgaben“ und „Stopp“ gehen ohne KI.");
    }
    const family = await localFamily(turn);
    if (family !== undefined) return family;
    const memory = await memoryRequest(turn);
    if (memory && "reply" in memory) return memory.reply;
    const uncertainProfile = memory?.uncertainProfile;
    const person = await aboutPerson(turn);
    if (person) return person;
    const social = await socialMoment(turn);
    if (social) return social;
    const local = enabled && !conversational && directReply(msg.text);
    if (local) return reply(local);
    const { data, error } = await client.rpc("wa_reserve", { ...lease, budget: DAILY_MESSAGE_LIMIT,
      reply_to: msg.context ? digest(config, "sent", msg.context) : undefined,
    });
    if (error) throw new Error("Budget unavailable");
    if (data?.limited) return reply("Euer KI-Limit für heute ist erreicht. „Offene Aufgaben“ geht weiter.");
    if (!data) return reply("Bitte sende deine Frage noch einmal.");
    const previous = !enabled && typeof data.context === "string"
      ? z.string().parse(open(config, "question:" + data.source, data.context)) : undefined;
    const quota = { familyId: auth.family, metric: "chat_answer" as const, operationKey: "wa:" + job.event_key };
    const monthly = billingEntitlementsEnabled();
    if (monthly) {
      const reservation = await reserveMonthlyUsage(quota, client);
      if (!reservation.allowed) return reply("Euer Monatslimit für Fragen ist erreicht.");
      if (reservation.duplicate) return reply("Diese Nachricht wurde schon verarbeitet.");
    }
    if (enabled) {
      try {
        if(refresh && conversational && !msg.context && !msg.forwarded && !msg.afterFile && !msg.run && !transcribed && !control && !uncertainProfile){
          const arrived=await refresh().catch(()=>{throw new PlanningError("Sequence unavailable")});
          if(arrived?.pause)return await paused(turn, arrived.pause,arrived.once);
        }
        const answer = await pilot(turn, uncertainProfile);
        return answer && turn.once ? { ...answer, refs: undefined, buttons: undefined, personalLookup: true } : answer;
      } catch (error) {
        if (!(error instanceof PlanningError)) throw error;
        if (monthly) await releaseMonthlyUsage(quota, client);
        return { ...reply("Ich konnte deine Nachricht gerade nicht verstehen. Bitte versuch es später noch einmal."), personalLookup: true };
      }
    }
    const requests = await understand(auth.actor, job.received_at, msg.text, previous).catch(() => null);
    if (!requests && monthly) await releaseMonthlyUsage(quota, client);
    if (!requests) return reply("Ich konnte deine Nachricht gerade nicht verstehen. Bitte versuch es später noch einmal.");
    if (!requests.length || requests.length > 5) return reply("Bitte schick höchstens fünf Wünsche auf einmal.");
    if (requests.length > 1) return cards.splitRequests(requests);
    intent = requests[0];
  }
  return taskIntent(turn, cards, intent);
}
