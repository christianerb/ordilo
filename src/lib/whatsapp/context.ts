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

export function readContext(config: Config, binding: string, auth: Access, data: { source: string; sealed: string }) {
  try {
    return references.parse(open(config, label(binding, data.source, auth), data.sealed));
  } catch {
    return undefined;
  }
}
