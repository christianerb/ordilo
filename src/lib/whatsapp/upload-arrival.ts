import "server-only";
import type { Config } from "./config";
import { readContext } from "./context";
import type { Backend } from "./job";
import type { Reply } from "./messages";
import { readUpload, uploadCopy } from "./recent-upload";
import { offerEvent } from "./upload-calendar";

type Job = { id: number; lease: string; event_key: string; binding: string; received_at: string };
type Owner = { actor: string; family: string; scopes?: string[] };

// A file carries no language of its own choosing. Follow the last turn this
// sender wrote, and fall back to the language of the upload receipt.
async function chatLanguage(client: Backend, config: Config, job: Job, auth: Owner) {
  const { data } = await client.from("wa_jobs").select("event_key,agent_context")
    .eq("binding", job.binding).eq("phase", "sent").lt("id", job.id).not("agent_context", "is", null)
    .order("id", { ascending: false }).limit(1).abortSignal(AbortSignal.timeout(1500)).maybeSingle();
  if (!data?.agent_context) return;
  const context = readContext(config, job.binding, { ...auth, scopes: auth.scopes ?? [] },
    { source: data.event_key, sealed: data.agent_context });
  return (context?.exchange ?? context?.interrupted)?.language;
}

// The first message about a file once it is readable: what it is, where it
// went and the one decision left. Returns nothing if it could not be read.
// Without a question from the sender this neither costs a chat reservation
// nor depends on a memory revision.
export async function uploadArrival(client: Backend, config: Config, job: Job, auth: Owner, to: string,
  file: { doc: string; source: string }): Promise<Reply | undefined> {
  const { doc } = file;
  const { data } = await client.from("documents").select("status,mime_type").eq("id", doc)
    .eq("family_id", auth.family).eq("uploaded_by", auth.actor).maybeSingle().throwOnError();
  if (!data || data.status === "failed") return;
  const language = await chatLanguage(client, config, job, auth).catch(() => undefined) ?? "de";
  const { labels } = await uploadCopy(language, auth.actor);
  const plain = (text: string): Reply => ({ private: true, personalLookup: true, deferred: true, text });
  try {
    const reading = await readUpload(client, auth, { job: job.id, claim: job.lease }, doc, "", language, {
      summary: true, arrival: true, offer: offerEvent(client, config, job, auth, to, file, language),
    });
    if (reading === "pending") return plain(labels.pending);
    return reading ? { ...reading, conversational: undefined, deferred: true } : plain(labels.withheld);
  } catch {
    return plain((data.mime_type === "application/pdf" ? labels.filedPdf : labels.filedPhoto) + " " + labels.invite);
  }
}
