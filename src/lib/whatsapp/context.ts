import "server-only";
import { earlierUserTurns } from "@/lib/agent/conversation";
import { focus } from "@/lib/week/talk";
import { references } from "@/lib/agent/contracts";
import type { Context } from "@/lib/agent/context";
import { open, seal, type Config } from "./config";
const weekContext = () => references.extend({ week: focus });

type Access = { actor: string; family: string; scopes: string[] };
function label(binding: string, event: string, auth: Access) {
  return JSON.stringify(["whatsapp-agent-v1", binding, event, auth.actor, auth.family, auth.scopes]);
}

export function storeContext(
  config: Config,
  binding: string,
  event: string,
  auth: Access,
  refs: Context & { week?: import("@/lib/week/talk").Focus },
) {
  return seal(
    config,
    label(binding, event, auth),
    refs.week ? weekContext().parse(refs) : references.parse(refs),
  );
}

function decodeContext(
  config: Config,
  binding: string,
  auth: Access,
  data: { source: string; sealed: string },
) {
  try {
    return references.parse(open(config, label(binding, data.source, auth), data.sealed));
  } catch {
    return undefined;
  }
}

// A quoted thought preview is not a conversation turn or a pending task.
export function readContext(...args: Parameters<typeof decodeContext>): Context | undefined {
  const refs = decodeContext(...args);
  // A report may be followed by a correction instead of a button tap.
  // Never expose the selectable action, account or response to the planner.
  if (refs?.interrupted && (refs.spokenRequest || refs.preference?.action.kind === "familyNote"))
    return { visible: [], more: false, filter: { match: null, from: null, through: null }, interrupted: refs.interrupted };
  return refs?.preference || refs?.capture || refs?.absence || refs?.spokenRequest ? undefined : refs;
}

export function readPreference(...args: Parameters<typeof decodeContext>) {
  return decodeContext(...args)?.preference;
}

export function readSpokenRequest(...args: Parameters<typeof decodeContext>) {
  return decodeContext(...args)?.spokenRequest;
}

export function readAbsence(...args: Parameters<typeof decodeContext>) {
  return decodeContext(...args)?.absence;
}

export function readCapture(...args: Parameters<typeof decodeContext>) {
  return decodeContext(...args)?.capture;
}

export function readWeekContext(
  config: Config,
  binding: string,
  auth: Access,
  data: { source: string; sealed: string },
) {
  try {
    return weekContext().parse(open(config, label(binding, data.source, auth), data.sealed));
  } catch {
    return undefined;
  }
}

export function readWeekFocus(...args: Parameters<typeof readWeekContext>) {
  return readWeekContext(...args)?.week;
}

// Retain only the speaker's already masked turns. Bind them to the
// original scope, revision and clock even across multiple interruptions.
export function resumeAfterLookup(
  config: Config,
  binding: string,
  auth: Access,
  data: { source: string; sealed: string },
  received: string,
) {
  const prior = readContext(config, binding, auth, data);
  const history = prior
    ? prior.exchange ?? prior.interrupted
    : readWeekContext(config, binding, auth, data)?.interrupted;
  if (history) return earlierUserTurns(history, history.revision, received);
}
