import "server-only";
import type { Access, Backend, LinkedJob } from "./job";
import type { Config } from "./config";
import type { Inbound, Reply } from "./messages";

type Decide = (client: Backend, config: Config, job: LinkedJob, auth: Access, msg: Inbound) => Promise<Reply | null>;

// Each prefix belongs to one signed card. The handler checks the signature,
// the quoted message and the current grants again.
const handlers: Record<string, Decide> = {
  "nudge-choice": async (client, config, job, _auth, msg) =>
    (await import("./nudge-choice")).answerChoice(client, config, job, msg),
  preference: async (...input) => (await import("./preferences")).decidePreference(...input),
  "spoken-request": async (...input) => (await import("./spoken-request")).decideRequest(...input),
  daycare: async (...input) => (await import("./daycare")).decideDaycare(...input),
  async partner(client, config, job, auth, msg) {
    const { profilesAllowed } = await import("./family");
    if (!msg.context || msg.forwarded || msg.run || msg.part || msg.afterFile ||
        !auth.scopes.includes("tasks.read") || !profilesAllowed(job.binding, msg.to))
      return { private: true, text: "Diese Anfrage ist nicht verfügbar." };
    const { memoryStore } = await import("./memory");
    return memoryStore(client, config, job, auth)
      .handle({ kind: "familyRequest", action: "button", button: msg.button! }, msg.to);
  },
};

export function buttonHandler(button?: string) {
  const at = button?.indexOf(":") ?? -1;
  const prefix = at > 0 ? button!.slice(0, at) : "";
  return Object.hasOwn(handlers, prefix) ? handlers[prefix] : undefined;
}
