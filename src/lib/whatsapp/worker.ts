import "server-only";
import { z } from "zod";
import { taskSummarySchema, scopesSchema } from "@ordilo/action-contract";
import type { createClient } from "@/lib/supabase/admin";
import { invokeChannelTask } from "@/lib/channels/tasks";
import { digest, open, seal, whatsappConfig, type Config } from "./config";
import { inbound, replySchema, type Inbound, type Reply } from "./messages";

type Backend = ReturnType<typeof createClient>;
const jobSchema = z.object({
  proposal_id: z.uuid().nullish(), id: z.number(), event_key: z.string(), subject: z.string(), binding: z.uuid().nullable(),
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

async function reply(config: Config, client: Backend, job: Job, msg: Inbound, auth?: Access): Promise<Reply | null> {
  const info = (text: string) => ({ text, private: false });
  if (/^(hilfe|support)[?!.]?$/i.test(msg.text)) return info("Schreib „Offene Aufgaben“ oder „Stopp“ zum Trennen. Hilfe bekommst du bei info@ordilo.de.");
  if (msg.command === "stop") return info("WhatsApp ist getrennt.");
  if (msg.command === "pair" && job.binding && !auth) {
    return info("Öffne in Ordilo die Verbindungen und aktualisiere die Liste. Prüfe deine Nummer und gib den Zugriff frei.");
  }
  if (!auth || !job.binding) return info("Öffne in Ordilo die Einstellungen und verbinde WhatsApp unter „Verbindungen“.");
  if (!/^offene aufgaben[?!.]?$/i.test(msg.text)) {
    const { dialog } = await import("./dialog");
    return dialog(client, config, { ...job, binding: job.binding }, auth, msg);
  }
  if (!auth.scopes.includes("tasks.read")) return info("Bitte erlaube in Ordilo zuerst das Lesen von Aufgaben.");
  const result = await invokeChannelTask(client, {
    binding: job.binding, provider: "whatsapp", digest: job.subject,
  }, { action: "tasks.list", input: { status: "open", limit: 8 } });
  if (result.error) throw new Error("Read failed");
  const tasks = taskSummarySchema.array().parse(result.tasks);
  const lines = tasks.map(t => "• " + t.title.replace(/\s+/g, " ").slice(0, 200) +
    (t.due_date ? " · " + t.due_date.split("-").reverse().join(".") : ""));
  if (result.nextOffset) lines.push("Weitere Aufgaben findest du in Ordilo.");
  return { text: lines.join("\n") || "Ihr habt keine offenen Aufgaben.", private: true };
}

async function deliver(config: Config, to: string, response: Reply) {
  const result = await fetch(`https://graph.facebook.com/${config.version}/${config.phoneId}/messages`, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { Authorization: "Bearer " + config.access, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to,
      ...(response.buttons ? {
        type: "interactive", interactive: {
          type: "button", body: { text: response.text },
          action: { buttons: response.buttons.map(reply => ({ type: "reply", reply })) },
        },
      } : { type: "text", text: { body: response.text, preview_url: false } }) }),
  });
  if (!result.ok) throw new Error("Delivery failed");
  const data = z.object({ messages: z.array(z.object({ id: z.string() })).min(1) }).parse(await result.json());
  return digest(config, "sent", data.messages[0].id);
}

async function processJob(client: Backend, config: Config, job: Job) {
  async function finish(outcome: string, content?: string) {
    const { error } = await client.rpc("wa_finish", { job: job.id, claim: job.lease, outcome, content });
    if (error) throw new Error("Checkpoint failed");
  }
  try {
    const payload = open(config, job.phase + ":" + job.event_key, job.payload);
    if (job.phase === "inbox") {
      const msg = inbound.parse(payload);
      if (digest(config, "sender", msg.to) !== job.subject) return finish("dead");
      const response = await reply(config, client, job, msg, await authority(client, job));
      if (!response) return; // A split has already checkpointed the entire batch.
      return finish("outbox", seal(config, "outbox:" + job.event_key, { to: msg.to, ...response }));
    }
    const output = outbound.parse(payload);
    if (digest(config, "sender", output.to) !== job.subject ||
        (output.private && !await authority(client, job)) ||
        Date.now() >= Date.parse(job.received_at) + 86400000 - 10000) return finish("dead");
    if (output.expires && Date.parse(output.expires) <= Date.now()) return finish("dead");
    return finish("sent", await deliver(config, output.to, output));
  } catch {
    return finish("retry");
  }
}

export async function drainWhatsApp(client: Backend) {
  const config = whatsappConfig();
  if (!config) return;
  for (let i = 0; i < 12; i++) {
    const { data, error } = await client.rpc("wa_claim_job", {});
    if (error || !data) break;
    await processJob(client, config, jobSchema.parse(data));
  }
}
