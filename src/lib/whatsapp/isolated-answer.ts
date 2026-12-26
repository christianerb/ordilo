import "server-only";
import { DAILY_MESSAGE_LIMIT } from "@/lib/ai/rate-limit";
import { billingEntitlementsEnabled, reserveMonthlyUsage, releaseMonthlyUsage } from "@/lib/billing/quota";
import type { createClient } from "@/lib/supabase/admin";

type Job = { id: number; lease: string; event_key: string };
type Generate = (actor: string, input: string, unavailable: () => void) => Promise<string>;

export async function isolatedAnswer(
  client: ReturnType<typeof createClient>, job: Job, auth: { actor: string; family: string },
  input: string, generate: Generate,
) {
  // Empty input only returns local usage help. Never consume a pending follow-up.
  if (!input) return generate(auth.actor, input, () => {});
  const { data, error } = await client.rpc("wa_reserve", {
    job: job.id, claim: job.lease, budget: DAILY_MESSAGE_LIMIT, reply_to: "isolated",
  });
  if (error || !data) return "Ich konnte dein Limit nicht prüfen. Versuch es später erneut.";
  if (data.limited) return "Euer KI-Limit für heute ist erreicht.";
  const quota = { familyId: auth.family, metric: "chat_answer" as const, operationKey: "wa:" + job.event_key };
  const monthly = billingEntitlementsEnabled();
  if (monthly) {
    const reservation = await reserveMonthlyUsage(quota, client);
    if (!reservation.allowed) return "Euer Monatslimit für Fragen ist erreicht.";
    if (reservation.duplicate) return "Diese Nachricht wurde schon verarbeitet.";
  }
  let failed = false;
  try {
    return await generate(auth.actor, input, () => { failed = true; });
  } catch {
    failed = true;
    return "Das hat gerade nicht geklappt. Versuch es bitte später erneut.";
  } finally {
    if (monthly && failed) await releaseMonthlyUsage(quota, client);
  }
}

// The outbox checks the current revision for every conversational reply.
// Carry its identifier only. Never decrypt stored content or send it to the model.
export async function isolatedReply(...args: Parameters<typeof isolatedAnswer>) {
  const [client, job] = args;
  const { data, error } = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
  if (error || !data) return { private: true, text: "Ich konnte deine Freigabe nicht prüfen. Versuch es später erneut." };
  const memoryRevision = data.revision ?? undefined;
  return { private: true, conversational: true, memoryRevision, text: await isolatedAnswer(...args) };
}
