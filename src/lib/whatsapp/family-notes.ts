import "server-only";
import { cardCopy } from "@/lib/agent/card-copy";
import {
  noteCommand,
  prepareFamilyNote,
  type FamilyNoteQuery,
  type NoteStyle,
} from "@/lib/agent/family-notes";
import type { FamilyNoteChange } from "@/lib/agent/contracts";
import { digest, type Config } from "./config";
import { decodeMergedMemory, memoryKey, memoryStore } from "./memory";
import type { Inbound, Reply } from "./messages";
import { allowed, message, preview, stale, type Auth, type Client, type Job } from "./preferences";

const noteDigest = (config: Config, note: string) => digest(config, "family-note", note);
// Loads both groups before the preview, because a tap only reads the cache.
async function noteCopy(language: string, actor?: string) {
  const [card, replies] = await Promise.all([
    cardCopy("notes", language, actor),
    cardCopy("noteReplies", language, actor),
  ]);
  return { labels: { ...card.labels, ...replies.labels }, locale: card.locale };
}
const quote = (value: string) => "„" + value + "“";

async function read(client: Client, job: Job) {
  const { data, error } = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
  return error || !data || data.family_revision === undefined ? undefined : data;
}

function styleText(style: NoteStyle, l: Record<string, string>) {
  return [
    style.short !== undefined && (style.short ? l.short : l.normal),
    style.emojis !== undefined && (style.emojis ? l.emojis : l.plain),
    style.tone && l[style.tone],
  ]
    .filter(Boolean)
    .join(" ");
}

export async function familyNote(
  client: Client,
  config: Config,
  job: Job,
  auth: Auth,
  msg: Inbound,
  request: FamilyNoteQuery,
): Promise<Reply | null> {
  if (!allowed(job, auth, msg) || !msg.messageId || msg.command !== "text" || msg.context || msg.fragmentCount) return stale;
  const store = memoryStore(client, config, job, auth);
  if (request.action === "show") {
    const { labels: l, locale } = await noteCopy(request.language, auth.actor);
    // The German list also explains the typed commands, which only exist in German.
    const shown = await store.handle({ kind: "show" }, msg.to, undefined, "", undefined,
      locale === "de" ? undefined : { list: { title: l.list, empty: l.empty, more: l.more } });
    return shown && { ...shown, personalLookup: true };
  }
  const row = await read(client, job);
  if (!row) return stale;
  const memory = decodeMergedMemory(config, memoryKey(job.binding, auth), auth.family, row);
  const draft = prepareFamilyNote(request, msg.text, memory);
  if ("style" in draft) {
    const { labels } = await cardCopy("style", request.language, auth.actor);
    return store.handle(draft.style, msg.to, undefined, "", undefined, { text: styleText(draft.style, labels) });
  }
  const { labels: l, locale } = await noteCopy(request.language, auth.actor);
  const answer = (text: string): Reply => ({
    ...message(text),
    conversational: true,
    memoryRevision: row.revision ?? undefined,
    familyMemoryRevision: row.family_revision ?? undefined,
  });
  if (!auth.scopes.includes("tasks.propose")) return answer(l.locked);
  if ("error" in draft) {
    const { error } = draft;
    const shown = "candidates" in draft ? draft.candidates.slice(-8).map((note) => "• " + note) : [];
    return answer([l[error], ...(shown.length ? [l.exact, shown.join("\n")] : [])].join("\n\n"));
  }
  const { change, prior } = draft;
  const lines = {
    add: [l.askAdd, quote(change.text ?? "")],
    replace: [l.askReplace, l.before + "\n" + quote(prior ?? ""), l.after + "\n" + quote(change.text ?? "")],
    remove: [l.askRemove, quote(prior ?? "")],
    clear: [l.askClear],
    stopLearning: [l.askStop],
  }[change.action];
  const action: FamilyNoteChange = {
    kind: "familyNote",
    ...change,
    previous: prior ? noteDigest(config, prior) : null,
    expected: row.revision ?? null,
    expectedFamily: row.family_revision ?? null,
    language: request.language,
  };
  return {
    ...preview(config, job, action, lines.join("\n\n"), l[change.action], l.cancel, locale),
    memoryRevision: row.revision ?? undefined,
    familyMemoryRevision: row.family_revision ?? undefined,
  };
}

// The tap was checked by the caller. Here only the stored state counts.
export async function confirmFamilyNote(
  client: Client,
  config: Config,
  job: Job,
  auth: Auth,
  msg: Inbound,
  action: FamilyNoteChange,
  expires: string,
): Promise<Reply | null> {
  const { labels: l } = await noteCopy(action.language);
  const outdated = message(l.stale);
  const row = await read(client, job);
  if (!row || Date.parse(expires) <= Date.now()) return outdated;
  const memory = decodeMergedMemory(config, memoryKey(job.binding, auth), auth.family, row);
  const prior = action.previous
    ? memory.notes.filter((note) => noteDigest(config, note) === action.previous)
    : [];
  if (action.previous && prior.length !== 1) return outdated;
  const done = {
    add: l.saved,
    replace: l.changed,
    remove: l.removed,
    clear: l.cleared,
    stopLearning: l.stopped,
  }[action.action];
  return memoryStore(client, config, job, auth).handle(
    noteCommand(action.action, action.text, prior[0]), msg.to, undefined, "", undefined,
    { text: done, full: l.full, stale: l.stale,
      expected: { memory: action.expected, family: action.expectedFamily } },
  );
}
