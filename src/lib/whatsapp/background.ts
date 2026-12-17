import "server-only";
import { digest, seal, type Config } from "./config";
import type { createClient } from "@/lib/supabase/admin";
import type { Reply } from "./messages";

type Client = ReturnType<typeof createClient>;
type Job = { id: number; lease: string; event_key: string };

import { researchSteps } from "@/lib/agent/research-plan";
export { researchSteps };

export async function checkpoint(client: Client, config: Config, job: Job, to: string, text: string,
  results: string[], revision: string | null) {
  const sealed = seal(config, "inbox:" + job.event_key, { to, command: "text", text, run: { results, revision } });
  const result = await client.rpc("wa_checkpoint_research", {
    job: job.id, claim: job.lease, completed: results.length, sealed,
  });
  if (result.error || !result.data) throw Error("Research checkpoint unavailable");
  return null;
}

export function researchCommand(text: string) {
  if (/^(?:bitte )?recherche (?:abbrechen|stoppen)[.!]?$/i.test(text)) return "cancel";
  if (/^(?:recherchestatus|wie weit ist die recherche)[?!.]?$/i.test(text)) return "status";
  if (/^(?:bitte )?recherchiere? (?:bitte )?im hintergrund[,:]? .{3,}/iu.test(text)) return "start";
}

export function progressNotice(text: string) {
  const count = researchSteps(text).length;
  return (count > 1 ? "Ich prüfe die " + count + " Punkte einzeln. " : "Ich schaue nach und melde mich hier. ") +
    "Mit „Recherchestatus“ siehst du, wie weit ich bin. Mit „Recherche abbrechen“ stoppst du die Antwort.";
}

export async function researchJob(client: Client, config: Config, job: Job, to: string, text: string,
  operation: "status" | "cancel" | "start"): Promise<Reply | null> {
  const key = digest(config, "research", job.event_key);
  const { data, error } = await client.rpc("wa_research", {
    job: job.id, claim: job.lease, operation,
    ...(operation === "start" && {
      next_key: key, sealed: seal(config, "inbox:" + key, { to, command: "text", text }),
      acknowledgement: seal(config, "outbox:" + job.event_key, {
        to, private: true, deferred: true,
        text: progressNotice(text),
      }),
    }),
  });
  if (error) throw Error("Research checkpoint failed");
  if (data === "started") return null;
  const messages: Record<string, string> = {
    cancelled: "Alles klar, ich schicke dir dazu keine Antwort mehr.",
    idle: "Gerade läuft keine Recherche.",
    waiting: "Deine Recherche steht noch an.",
    running: "Ich bin noch dran.",
    retrying: "Beim Nachschlagen hat es gehakt. Ich versuche es noch mal.",
    "step-1": "Ich habe den ersten Punkt geprüft und mache mit dem zweiten weiter.",
    "step-2": "Zwei Punkte sind geprüft. Ich bin beim letzten.",
    sending: "Das Ergebnis geht gerade raus.",
    busy: "Eine Recherche läuft schon. Warte kurz oder schreib „Recherche abbrechen“.",
  };
  return { private: true, text: messages[data] ?? "Ich konnte die Recherche gerade nicht prüfen." };
}
