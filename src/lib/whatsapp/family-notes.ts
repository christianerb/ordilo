import "server-only";
import { cardCopy, fillCopy } from "@/lib/agent/card-copy";
import {
  noteCommand,
  prepareFamilyNote,
  relatedNotes,
  type FamilyNoteQuery,
} from "@/lib/agent/family-notes";
import type { FamilyNoteChange } from "@/lib/agent/contracts";
import { digest, type Config } from "./config";
import { decodeMergedMemory, memoryKey, memoryStore } from "./memory";
import type { Inbound, Reply } from "./messages";
import { allowed, message, preferenceToken, preview, stale, type Auth, type Client, type Job } from "./preferences";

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

export async function familyNote(
  client: Client,
  config: Config,
  job: Job,
  auth: Auth,
  msg: Inbound,
  request: FamilyNoteQuery,
  privateOnly = false,
): Promise<Reply | null> {
  if (!allowed(job, auth, msg) || !msg.messageId || msg.command !== "text" || msg.context || msg.fragmentCount) return stale;
  return notePreview(client, config, job, auth, msg, request, msg.text, privateOnly);
}

export async function reportedNote(client: Client, config: Config, job: Job, auth: Auth, msg: Inbound,
  text: string, language: string) {
  if (!allowed(job, auth, msg) || msg.command !== "button" || !msg.context) return stale;
  return notePreview(client, config, job, auth, msg,
    { action: "add", text, permission: "explicit", keywords: [], language }, text);
}

async function notePreview(client: Client, config: Config, job: Job, auth: Auth, msg: Inbound,
  request: FamilyNoteQuery, source: string, privateOnly = false): Promise<Reply | null> {
  const store = memoryStore(client, config, job, auth);
  if (request.action === "show") {
    if (request.permission !== "explicit") return stale;
    const { labels: l, locale } = await noteCopy(request.language, auth.actor);
    // The German list also explains the typed commands, which only exist in German.
    const shown = await store.handle({ kind: "show" }, msg.to, undefined, "", undefined,
      locale === "de" ? undefined : { list: { title: l.list, empty: l.empty, more: l.more } });
    return shown && { ...shown, personalLookup: true };
  }
  const row = await read(client, job);
  if (!row) return stale;
  const memory = decodeMergedMemory(config, memoryKey(job.binding, auth), auth.family, row);
  const draft = prepareFamilyNote(request, source, memory);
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
  if (change.action === "add" && change.text) {
    const related = relatedNotes(memory.notes, change.text);
    if (related.length) lines.push(l.related, ...related.map(quote));
  }
  const action: FamilyNoteChange = {
    kind: "familyNote",
    ...change,
    previous: prior ? noteDigest(config, prior) : null,
    expected: row.revision ?? null,
    expectedFamily: row.family_revision ?? null,
    language: request.language,
  };
  if (change.action === "clear") {
    if (privateOnly) return deletionPreview(config, job, action, "private", memory.privateNotes?.length ?? 0);
    const choice = preview(config, job, { ...action, clearScope: "choose" }, l.askClear, l.sharedNotes, l.cancel, locale);
    choice.buttons!.splice(1, 0, { title: l.privateNotes, id: preferenceToken(config, job.event_key, "private") });
    return { ...choice, memoryRevision: row.revision ?? undefined, familyMemoryRevision: row.family_revision ?? undefined };
  }
  return {
    ...preview(config, job, action, lines.join("\n\n"), l[change.action], l.cancel, locale),
    memoryRevision: row.revision ?? undefined,
    familyMemoryRevision: row.family_revision ?? undefined,
  };
}

async function deletionPreview(config: Config, job: Job, action: FamilyNoteChange,
  clearScope: "shared" | "private", count: number, expires?: string): Promise<Reply> {
  const { labels: l, locale } = await noteCopy(action.language);
  const title = fillCopy(clearScope === "shared" ? l.confirmShared : l.confirmPrivate, { count: String(count) });
  return {
    ...preview(config, job, { ...action, clearScope }, title, l.clear, l.cancel, locale, expires),
    memoryRevision: action.expected ?? undefined,
    familyMemoryRevision: action.expectedFamily ?? undefined,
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
  selection: "shared" | "private" = "shared",
): Promise<Reply | null> {
  const { labels: l } = await noteCopy(action.language);
  const outdated = message(l.stale);
  const row = await read(client, job);
  if (!row || Date.parse(expires) <= Date.now()) return outdated;
  const memory = decodeMergedMemory(config, memoryKey(job.binding, auth), auth.family, row);
  const expected = { memory: action.expected, family: action.expectedFamily };
  if (action.action === "clear") {
    if (!action.clearScope || action.expected !== row.revision || action.expectedFamily !== row.family_revision)
      return outdated;
    if (action.clearScope === "choose") {
      const count = selection === "shared" ? memory.notes.length : memory.privateNotes?.length ?? 0;
      return deletionPreview(config, job, action, selection, count, expires);
    }
    const personal = action.clearScope === "private";
    return memoryStore(client, config, job, auth).handle(
      personal ? { kind: "privateNotes", action: "clear" } : { kind: "clearFamilyNotes" },
      msg.to, undefined, "", undefined, { text: personal ? l.clearedPrivate : l.cleared, stale: l.stale, expected },
    );
  }
  const prior = action.previous
    ? memory.notes.filter((note) => noteDigest(config, note) === action.previous)
    : [];
  if (action.previous && prior.length !== 1) return outdated;
  const done = {
    add: l.saved,
    replace: l.changed,
    remove: l.removed,
    stopLearning: l.stopped,
  }[action.action];
  return memoryStore(client, config, job, auth).handle(
    noteCommand(action.action, action.text, prior[0]), msg.to, undefined, "", undefined,
    { text: done, full: l.full, stale: l.stale,
      expected },
  );
}
