import "server-only";
import { berlinDay } from "@/lib/berlin-date";
import { conversationalPilot, initiativeMode } from "@/lib/agent/capabilities";
import { safe } from "@/lib/agent/episodes";
import { assessInitiative, type InitiativeEvidence } from "@/lib/agent/initiative-decision";
import { pruneSettings, shiftDay, type AdvisorSettings } from "@/lib/agent/initiative-preferences";
import { collectRecords, type RecordFact } from "./advisor-evidence";
import { digest, type Config } from "./config";
import type { DialogTurn } from "./dialog-turn";
import { decodePersonalBlob, memoryKey } from "./memory";
import type { Reply } from "./messages";
import type { Client } from "./preferences";
import type { EligibleSchedule } from "./proactive";

type Lane = "morning" | "nudge";
export type Suggestion = { note: string; claim: () => Promise<boolean> };
function preferences(settings: AdvisorSettings) {
  return {
    priority: settings.priority,
    avoid: settings.pauses.flatMap(p => p.subject ? [p.subject] : []),
  };
}
function paused(settings: AdvisorSettings) {
  return settings.suspended || settings.pauses.some(p => p.subject === null);
}
function report(lane: Lane | "inline", outcome: string) {
  // Only low-cardinality counters. Never log text, source IDs, users or model errors.
  console.info("whatsapp.initiative", { lane, outcome });
}

// Guard every model call as well as dispatch. The delivery guard atomically
// consumes the ordinary schedule claim. It cannot create a new send window.
export async function scheduledSuggestion(client: Client, config: Config, row: EligibleSchedule,
  to: string, before: AdvisorSettings, lane: Lane, hhmm: string): Promise<Suggestion | undefined> {
  const phase = initiativeMode(row.binding);
  const day = row.local_day;
  const settings = pruneSettings(before, day);
  if (!phase || !row.personal_sealed || !row.grants.includes("tasks.read") || paused(settings) ||
      !conversationalPilot(row.binding, to) || !row.morning_enabled || !row.morning_time ||
      (lane === "morning" ? !row.morning_due :
        !row.nudge_due || phase === "briefing" || settings.level !== "timely" || row.morning_due)) return;
  const signal = AbortSignal.timeout(14000);
  const args = { p_binding: row.binding, p_day: day, p_kind: lane, p_version: row.updated_at, p_memory: row.personal_sealed };
  const authorized = async (step = "check", snapshot?: string, topic?: string) => {
    if (signal.aborted || phase !== initiativeMode(row.binding) || !conversationalPilot(row.binding, to)) return false;
    const { data, error } = await client.rpc("wa_initiative_guard", {
      ...args, p_phase: step, p_snapshot: snapshot, p_topic: topic,
    });
    if (error) throw Error("Initiative check failed");
    return data === true;
  };
  const hash = (purpose: string, value: unknown) =>
    digest(config, "initiative-" + purpose, JSON.stringify([row.binding, value]));
  const snapshotOf = (records: RecordFact[]) => hash("input", [phase, settings, records]);
  try {
    if (!await authorized()) return;
    const records = await collectRecords(client, row, settings, day);
    if (!records.some(r => r.fact.source !== "calendar")) return;
    const snapshot = snapshotOf(records);
    if (!await authorized("reserve", snapshot)) return;
    const next = row.morning_time > hhmm ? day : shiftDay(day, 1);
    const occasion = (lane === "morning" ? "Scheduled morning briefing. Basic tasks for today and calendar are already listed." :
      "Time-critical interruptions explicitly enabled. Next morning briefing " + next + " " + row.morning_time + ".") +
      " Local time " + day + " " + hhmm + ".";
    const input: InitiativeEvidence = { language: settings.language, ...preferences(settings),
      surface: lane === "morning" ? "digest" : "background", interruptionsAllowed: lane === "nudge",
      occasion, facts: records.map(r => r.fact) };
    const result = await assessInitiative(row.actor_id, input, signal, authorized);
    report(lane, phase + "." + result.delivery);
    if (phase === "shadow" || !result.note || result.primary === null ||
        result.delivery !== (lane === "morning" ? "briefing" : "now")) return;
    const primary = records[result.primary];
    if (!primary || primary.fact.source === "calendar") return;
    // A watch review date alone is not a deadline. An interruption also needs a dated source.
    if (lane === "nudge" && (!result.beforeNext || !primary.fact.day || primary.fact.day < day ||
        primary.fact.day > next || !["task", "document"].includes(primary.fact.source))) return;
    const topic = hash("topic", primary);
    return { note: result.note, claim: async () => {
      if (!await authorized()) return false;
      const fresh = await collectRecords(client, row, settings, day);
      if (snapshotOf(fresh) !== snapshot) return false;
      return authorized("deliver", snapshot, topic);
    } };
  } catch {
    report(lane, "unavailable");
    return;
  }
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
  const signal = AbortSignal.timeout(6500);
  const day = berlinDay(new Date());
  async function read() {
    if (signal.aborted || initiativeMode(job.binding) !== phase || !conversationalPilot(job.binding, msg.to)) return;
    const { data, error } = await client.rpc("wa_memory_read", { job: job.id, claim: job.lease });
    if (error || !data || data.learning_pending || data.revision !== answer.memoryRevision) return;
    return decodePersonalBlob(config, memoryKey(job.binding, auth), data.sealed)?.advisor;
  }
  try {
    const before = await read();
    if (!before) return answer;
    const settings = pruneSettings(before, day);
    if (paused(settings)) return answer;
    const identity = { binding: job.binding, family_id: auth.family, actor_id: auth.actor, subject_digest: job.subject };
    const records = await collectRecords(client, identity, settings, day);
    if (!records.length) return answer;
    const result = await assessInitiative(auth.actor, {
      language, surface: "conversation", interruptionsAllowed: false, occasion: "Active private chat on " + day + ". The draft already answers the user. Only flag a concrete issue with the current plan.",
      ...preferences(settings), facts: [...records.map(r => r.fact),
        { source: "turn", detail: msg.text }, { source: "draft", detail: answer.text }],
    }, signal, async () => !!await read());
    report("inline", phase + "." + result.delivery);
    if (phase === "shadow" || result.delivery !== "inline" || !result.note || result.primary === null ||
        ![result.primary, ...result.support].some(index => index < records.length) ||
        ![result.primary, ...result.support].includes(records.length) || !await read()) return answer;
    const fresh = await collectRecords(client, identity, settings, day);
    if (JSON.stringify(fresh) !== JSON.stringify(records) || !await read()) return answer;
    return { ...answer, text: answer.text + "\n\n" + result.note };
  } catch {
    report("inline", "unavailable");
    return answer;
  }
}
