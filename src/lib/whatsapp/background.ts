import "server-only";
import { digest, seal, type Config } from "./config";
import type { createClient } from "@/lib/supabase/admin";
import type { Reply } from "./messages";

type Client = ReturnType<typeof createClient>;
type Job = { id: number; lease: string; event_key: string };

export function researchSteps(text: string) {
  const parts = text.replace(/^(?:bitte )?recherchiere? (?:bitte )?im hintergrund[,:]? /iu, "").split(/;\s+/).map(s => s.trim());
  return parts.length >= 2 && parts.length <= 3 && parts.every(p => p.length >= 5) ? parts : [text];
}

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

export async function researchJob(client: Client, config: Config, job: Job, to: string, text: string,
  operation: "status" | "cancel" | "start"): Promise<Reply | null> {
  const key = digest(config, "research", job.event_key);
  const { data, error } = await client.rpc("wa_research", {
    job: job.id, claim: job.lease, operation,
    ...(operation === "start" && {
      next_key: key, sealed: seal(config, "inbox:" + key, { to, command: "text", text }),
      acknowledgement: seal(config, "outbox:" + job.event_key, {
        to, private: true, deferred: true,
        text: "Ich schaue nach und melde mich hier. Du kannst mir weiter schreiben oder mit „Recherche abbrechen“ die Antwort stoppen.",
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
    sending: "Das Ergebnis geht gerade raus.",
    busy: "Eine Recherche läuft schon. Warte kurz oder schreib „Recherche abbrechen“.",
  };
  return { private: true, text: messages[data] ?? "Ich konnte die Recherche gerade nicht prüfen." };
}
