import "server-only";
import { references } from "@/lib/agent/contracts";
import type { Context } from "@/lib/agent/context";
import { open, seal, type Config } from "./config";

type Access = { actor: string; family: string; scopes: string[] };
function label(binding: string, event: string, auth: Access) {
  return JSON.stringify(["whatsapp-agent-v1", binding, event, auth.actor, auth.family, auth.scopes]);
}

export function storeContext(config: Config, binding: string, event: string, auth: Access, refs: Context) {
  return seal(config, label(binding, event, auth), references.parse(refs));
}

function decodeContext(config: Config, binding: string, auth: Access, data: { source: string; sealed: string }) {
  try {
    return references.parse(open(config, label(binding, data.source, auth), data.sealed));
  } catch {
    return undefined;
  }
}

// A quoted thought preview is not a conversation turn or a pending task.
export function readContext(...args: Parameters<typeof decodeContext>) {
  const refs = decodeContext(...args);
  return refs?.capture ? undefined : refs;
}

export function readCapture(...args: Parameters<typeof decodeContext>) {
  return decodeContext(...args)?.capture;
}
