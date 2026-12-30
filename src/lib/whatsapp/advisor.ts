import "server-only";
import { berlinDay } from "@/lib/berlin-date";
import { conversationalPilot, initiativeMode } from "@/lib/agent/capabilities";
import { safe } from "@/lib/agent/episodes";
import { assessInitiative } from "@/lib/agent/initiative-decision";
import { pruneSettings, shiftDay, type AdvisorSettings } from "@/lib/agent/initiative-preferences";
import { collectRecords, type RecordFact, type SourceIdentity } from "./advisor-evidence";
import { evidenceFor, supported, type ChatOccasion, type Occasion, type ScheduledOccasion } from "./advisor-policy";
import { digest, type Config } from "./config";
import type { DialogTurn } from "./dialog-turn";
import { decodePersonalBlob, memoryKey } from "./memory";
import type { Reply } from "./messages";
import type { Client } from "./preferences";
import type { EligibleSchedule } from "./proactive-schedule";

type Phase = NonNullable<ReturnType<typeof initiativeMode>>;
type Lane = ScheduledOccasion["lane"];
export type Suggestion = { note: string; claim: () => Promise<boolean> };
type Review = {
  source: SourceIdentity;
  to: string;
  phase: Phase;
  read: (signal: AbortSignal) => Promise<AdvisorSettings | undefined>;
} & (ChatOccasion | (ScheduledOccasion & {
  reserve: (snapshot: string, signal: AbortSignal) => Promise<boolean>;
  deliver: (snapshot: string, topic: string) => Promise<boolean>;
}));

function report(lane: Occasion["lane"], outcome: string) {
  // Only low-cardinality counters. Never log text, source IDs, users or model errors.
  console.info("whatsapp.initiative", { lane, outcome });
}

// One budget covers permission checks, source reads, both model passes and
// revalidation. A stalled dependency cannot hold the ordinary reply hostage.
async function optional<T>(lane: Occasion["lane"], signal: AbortSignal, work: () => Promise<T>) {
  if (signal.aborted) return;
  let expire!: () => void;
  const timeout = new Promise<undefined>(resolve => { expire = () => resolve(undefined); });
  signal.addEventListener("abort", expire, { once: true });
  try {
    return await Promise.race([timeout, work()]);
  } catch {
    if (!signal.aborted) report(lane, "unavailable");
  } finally {
    signal.removeEventListener("abort", expire);
    if (signal.aborted) report(lane, "timeout");
  }
}

async function review(client: Client, config: Config, request: Review): Promise<Suggestion | undefined> {
  const { lane, day, source, phase } = request;
  const signal = AbortSignal.timeout(lane === "inline" ? 6500 : 14000);
  const enabled = () => !signal.aborted && phase === initiativeMode(source.binding) &&
    conversationalPilot(source.binding, request.to);
  const read = async () => {
    if (!enabled()) return;
    const value = await request.read(signal);
    return enabled() ? value : undefined;
  };
  const authorized = async () => !!await read();
  const hash = (purpose: string, value: unknown) =>
    digest(config, "initiative-" + purpose, JSON.stringify([source.binding, value]));

  return optional(lane, signal, async () => {
    const before = await read();
    if (!before) return;
    const settings = pruneSettings(before, day);
    if (settings.suspended || settings.pauses.some(p => p.subject === null)) return;
    const load = () => collectRecords(client, source, settings, day, signal);
    const snapshotOf = (records: RecordFact[]) => hash("input", [phase, settings, records]);
    const records = await load();
    const input = evidenceFor(request, settings, records);
    if (!input || !enabled()) return;
    const snapshot = snapshotOf(records);
    if (request.lane !== "inline" && !await request.reserve(snapshot, signal)) return;
    if (!enabled()) return;
    const result = await assessInitiative(source.actor_id, input, signal, authorized);
    if (!enabled()) return;
    report(lane, phase + "." + result.delivery);
    if (phase === "shadow" || !result.note || result.primary === null || !supported(request, records, result)) return;
    const primary = records[result.primary];
    return { note: result.note, claim: async () => {
      const current = await optional(lane, signal, async () => {
        if (!await authorized() || snapshotOf(await load()) !== snapshot) return false;
        return request.lane === "inline" ? authorized() : true;
      });
      if (!current || !enabled()) return false;
      // Never race the atomic schedule claim against a timeout or retry it.
      return request.lane === "inline" || request.deliver(snapshot, hash("topic", primary));
    } };
  });
}

export async function scheduledSuggestion(client: Client, config: Config, row: EligibleSchedule,
  to: string, before: AdvisorSettings, lane: Lane, hhmm: string): Promise<Suggestion | undefined> {
  const phase = initiativeMode(row.binding);
  const day = row.local_day;
  if (!phase || !row.personal_sealed || !row.grants.includes("tasks.read") || !row.morning_enabled || !row.morning_time ||
      (lane === "morning" ? !row.morning_due :
        !row.nudge_due || phase === "briefing" || before.level !== "timely" || row.morning_due)) return;
  const args = { p_binding: row.binding, p_day: day, p_kind: lane, p_version: row.updated_at, p_memory: row.personal_sealed };
  async function guard(step: "check" | "reserve" | "deliver", signal?: AbortSignal, snapshot?: string, topic?: string) {
    const query = client.rpc("wa_initiative_guard", { ...args, p_phase: step, p_snapshot: snapshot, p_topic: topic });
    const { data, error } = await (signal ? query.abortSignal(signal) : query);
    if (error) throw Error("Initiative check failed");
    return data === true;
  }
  return review(client, config, {
    source: row, to, phase, day, hhmm,
    ...(lane === "morning" ? { lane } : { lane, morningTime: row.morning_time, next: row.morning_time > hhmm ? day : shiftDay(day, 1) }),
    read: async signal => await guard("check", signal) ? before : undefined,
    reserve: (snapshot, signal) => guard("reserve", signal, snapshot),
    deliver: (snapshot, topic) => guard("deliver", undefined, snapshot, topic),
  });
}

// Extras are not written back into conversational context. Only an ordinary,
// direct, private answer is eligible. No cards, tool results or one-off turns.
export async function inlineSuggestion(turn: DialogTurn, answer: Reply) {
  const { client, config, job, auth, msg } = turn;
  const phase = initiativeMode(job.binding);
  const language = answer.refs?.exchange?.language;
  if (!phase || phase === "briefing" || !language || !answer.memoryRevision ||
      turn.once || turn.transcribed || job.research_parent || msg.command !== "text" || !msg.messageId ||
      msg.context || msg.part || msg.fragmentCount || msg.run || msg.forwarded || msg.afterFile || msg.media || msg.voice ||
      !answer.conversational || !answer.private || !answer.personalLookup || answer.buttons ||
      answer.fileSearch || answer.calendarRead || answer.refs?.exchange?.webLookup ||
      !answer.text || !safe(msg.text) || !safe(answer.text) || !auth.scopes.includes("tasks.read")) return answer;
  const suggestion = await review(client, config, {
    lane: "inline", day: berlinDay(new Date()), phase, to: msg.to, language, question: msg.text, draft: answer.text,
    source: { binding: job.binding, family_id: auth.family, actor_id: auth.actor, subject_digest: job.subject },
    read: async signal => {
      const { data, error } = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease }).abortSignal(signal);
      if (error || !data || data.learning_pending || data.revision !== answer.memoryRevision) return;
      return decodePersonalBlob(config, memoryKey(job.binding, auth), data.sealed)?.advisor;
    },
  });
  if (!suggestion || !await suggestion.claim()) return answer;
  return { ...answer, text: answer.text + "\n\n" + suggestion.note };
}
