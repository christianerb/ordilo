import { key } from "./family-graph";
import type { Focus } from "./family-focus";

// Missing fields share a conversational pattern across people. Only the
// current reader supplies a name or value. History cannot authorize a fact.
export function dialogueIdentity(focus: Focus, text: string) {
  return JSON.stringify(focus.gap ? ["gap",focus.field,focus.field === "school" ? focus.institution ?? "schule" : ""] :
    ["answer",focus.person,focus.field,text]);
}

// Parse the local reader's output, never the incoming message. A qualifier,
// extra sentence or mismatched subject must survive unchanged.
export function localSchool(text: string, focus: Focus) {
  const match = focus.field === "school" && /^(.+) besucht (?:die |das |den )?([^.!?]+)\.$/u.exec(text);
  return match && key(match[1]) === focus.person ? match : undefined;
}

export function localRoutine(text: string, focus: Focus) {
  const match = focus.field === "routine" && /^(.+) hat (\p{L}+) um (\d{1,2})(?::(\d\d))? Uhr ([\p{L} -]+)\.$/u.exec(text);
  return match && key(match[1]) === focus.person ? match : undefined;
}

// Keep only a keyed fingerprint inside the encrypted, short-lived context.
// A changed fact, person, grant or topic starts a fresh exchange.
export function familyDialogue(text: string, focus: Focus, fingerprint: string, previous: Focus | undefined, now: number) {
  const recent = previous?.graph === focus.graph && previous.memory === focus.memory
    ? previous.recent?.filter(item => item.at <= now && now - item.at < 30 * 60_000) ?? [] : [];
  const last = recent.find(item => item.key === fingerprint);
  const depth = last ? Math.min(last.depth + 1, 4) : 0;
  const next = { ...focus, recent:[{key:fingerprint, depth, at:last?.at ?? now},
    ...recent.filter(item => item.key !== fingerprint)].slice(0,12) };
  // Repetition can suppress an already asked question. It is not evidence
  // of a change, a source, a dispute or a new request.
  if (!last || text.length > 700 || text.includes("\n")) return { text, next };
  if (!focus.gap) {
    // Only elide the subject on an immediate repeat of the very same read.
    if (recent[0] !== last || previous?.person !== focus.person || previous.field !== focus.field ||
        previous.gap || focus.evidence) return { text, next };
    const school = localSchool(text, focus);
    if (school) return { text: school[2] + ".", next };
    const routine = localRoutine(text, focus);
    if (routine && key(routine[5]) === focus.activity) {
      const [, , day, hours, minutes] = routine;
      return { text: day[0].toUpperCase() + day.slice(1) + " um " + hours + (minutes ? ":" + minutes : "") + " Uhr.", next };
    }
    return { text, next };
  }
  const statement = text.split(/(?<=\.)\s+(?=[^.!?]+\?$)/u)[0];
  return { text: statement, next };
}
