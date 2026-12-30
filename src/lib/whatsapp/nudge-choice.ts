import "server-only";
import { proactiveFeatureEnabled } from "@/lib/agent/capabilities";
import type { createClient } from "@/lib/supabase/admin";
import { digest, equals, type Config } from "./config";
import { profilesAllowed } from "./family";
import { sealRecipient } from "./proactive-schedule";
import type { Inbound, Reply } from "./messages";

const choice = (config: Config, binding: string, enabled: boolean) =>
  "nudge-choice:" + digest(config, "pair-nudges", JSON.stringify([binding, enabled]));

export function pairingChoice(config: Config, binding: string, to: string, text: string): Reply {
  if (!proactiveFeatureEnabled(binding) || !profilesAllowed(binding, to)) return { private: false, text };
  return {
    private: false,
    text: text + "\n\nMöchtest du Familienanfragen, Antworten und Hinweise zu offenen Aufgaben oder Terminkonflikten erhalten? Nach der Freigabe in Ordilo kannst du hier wählen. Ohne Zustimmung bleibt es aus.",
    buttons: [{ id: choice(config, binding, true), title: "Ja, Hinweise" },
      { id: choice(config, binding, false), title: "Nein, danke" }],
  };
}

export async function answerChoice(client: ReturnType<typeof createClient>, config: Config,
  job: { binding: string; id: number; lease: string; received_at: string }, msg: Inbound): Promise<Reply> {
  const stale = { private: true, text: "Die Auswahl ist nicht mehr aktiv. Du kannst mir jederzeit sagen, ob du Familienhinweise möchtest." };
  if (!msg.context || msg.command !== "button" || !msg.button || msg.forwarded || msg.run || msg.part || msg.afterFile ||
      !profilesAllowed(job.binding, msg.to) || !proactiveFeatureEnabled(job.binding)) return stale;
  const enabled = equals(msg.button, choice(config, job.binding, true));
  if (!enabled && !equals(msg.button, choice(config, job.binding, false))) return stale;
  const consent = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
  if (consent.error) throw Error("Consent unavailable");
  if (!consent.data) return stale;
  // This offer may only initialize a preference. Replaying a pairing button
  // must never turn a later opt-out back on.
  const { data, error } = await client.from("wa_proactive_schedules").upsert({
    binding: job.binding, nudges_enabled: enabled, last_inbound_at: job.received_at,
    sealed_recipient: sealRecipient(config, job.binding, msg.to),
  }, { onConflict: "binding", ignoreDuplicates: true }).select("binding").maybeSingle();
  if (error) throw Error("Schedule save failed");
  if (!data) {
    // A retry finds the row from its first attempt. Confirm it, but never change it.
    const current = await client.from("wa_proactive_schedules").select("nudges_enabled").eq("binding", job.binding).maybeSingle();
    if (current.error) throw Error("Schedule unavailable");
    if (current.data?.nudges_enabled !== enabled) return stale;
  }
  return { private: true, text: enabled
    ? "Familienhinweise sind an. Von 20 bis 8 Uhr ist Ruhezeit. Du kannst die Hinweise jederzeit ausschalten."
    : "Alles klar, Familienhinweise bleiben aus." };
}
