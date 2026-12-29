import type { Focus } from "./family-focus";

// Missing fields share a conversational pattern across people. Only the
// current reader supplies a name or value. History cannot authorize a fact.
export function dialogueIdentity(focus: Focus, text: string) {
  return JSON.stringify(focus.gap ? ["gap",focus.field,focus.field === "school" ? focus.institution ?? "schule" : ""] :
    ["answer",focus.person,focus.field,text]);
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
  if (!last || !focus.gap || text.length > 700 || text.includes("\n")) return { text, next };
  const statement = text.split(/(?<=\.)\s+(?=[^.!?]+\?$)/u)[0];
  return { text: statement, next };
}
