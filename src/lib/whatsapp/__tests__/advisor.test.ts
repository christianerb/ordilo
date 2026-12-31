// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { changeAdvisor, type AdvisorRequest, type AdvisorSettings } from "@/lib/agent/initiative-preferences";
import { assessInitiative, type InitiativeChoice } from "@/lib/agent/initiative-decision";
import { collectRecords } from "../advisor-evidence";
import { inlineSuggestion, scheduledSuggestion } from "../advisor";
import { proposeAdvisor } from "../advisor-settings";
import { digest, seal } from "../config";
import { storeContext } from "../context";
import { dialogTurn } from "../dialog-turn";
import { memoryKey, decodePersonalBlob } from "../memory";
import type { Inbound, Reply } from "../messages";
import { decidePreference, type Client } from "../preferences";
import { runProactiveWhatsApp } from "../proactive";
import { sealRecipient, type EligibleSchedule } from "../proactive-schedule";

vi.mock("@/lib/agent/initiative-decision", () => ({ assessInitiative: vi.fn() }));
vi.mock("../family", async original => ({ ...await original<object>(), loadFamily: async () => undefined }));
const config = { phoneId: "123", number: "49123456789", version: "v27.0",
  access: "", verify: "", secret: "", key: randomBytes(32).toString("hex") };
const job = { id: 1, lease: randomUUID(), binding: randomUUID(), subject: digest(config, "sender", config.number),
  received_at: "2026-05-04T05:30:00Z", event_key: digest(config, "inbound", "message") };
const auth = { actor: randomUUID(), family: randomUUID(), scopes: ["tasks.read", "tasks.propose"] };
const key = memoryKey(job.binding, auth);
const day = "2026-05-04";
const clock = new Date(job.received_at);
const rev = randomUUID();
const subject = "actas del encuentro";
const request: AdvisorRequest = { operation: "briefing", source: null, permission: "explicit", subject: null, date: null };
const base = changeAdvisor(undefined, request, "es", day)!.next!;
const settings = changeAdvisor(base, { ...request, operation: "followUp", subject, date: day }, "es", day)!.next!;
const storage = (advisor?: AdvisorSettings) => seal(config, key, { version: 1, advisor, tone: "warm" });
const msg: Inbound = { command: "text", text: "Revisa las " + subject, to: config.number, messageId: "a" };
const rpc = vi.fn();
function withSignal<A extends unknown[]>(run: (...args: A) => Promise<unknown>) {
  return (...args: A) => {
    const result = run(...args);
    return Object.assign(result, { abortSignal: () => result });
  };
}
const client = { rpc: withSignal(rpc) } as unknown as Client;
const assess = vi.mocked(assessInitiative);
const proposal: InitiativeChoice = {
  delivery: "briefing", timing: "notApplicable", need: "unmet", reason: "followUp",
  primary: 0, support: [], beforeNext: false, note: "¿Ya tienes las actas del encuentro?",
};
const row: EligibleSchedule = {
  binding: job.binding, actor_id: auth.actor, family_id: auth.family, subject_digest: job.subject,
  grants: auth.scopes, updated_at: job.received_at, sealed_recipient: sealRecipient(config, job.binding, config.number),
  last_inbound_at: "2026-05-03T22:00:00Z", personal_sealed: storage(settings), family_sealed: null,
  morning_due: true, morning_enabled: true, morning_time: "07:30", weekly_due: false, nudge_due: false,
  timezone: "Europe/Berlin", local_day: day,
};
const advise = (override: Partial<AdvisorSettings> = {}) =>
  scheduledSuggestion(client, config, row, config.number, { ...settings, ...override }, "morning", "07:30");
const sender = () => vi.fn<typeof import("../worker").deliverWhatsAppMessage>().mockResolvedValue({ ok: true, sentDigest: "sent" });
const guard = (phase: string) => rpc.mock.calls.filter(([name, args]) =>
  name === "wa_initiative_guard" && args.p_phase === phase);
let schedule: EligibleSchedule;
let current: { revision: string; sealed: string };
let card: { source: string; sealed: string } | null;
let allowed: boolean;

beforeEach(() => {
  for (const name of ["ORDILO_AGENT_WHATSAPP", "ORDILO_AGENT_LOOP"]) vi.stubEnv(name, "1");
  for (const name of ["ORDILO_AGENT_INITIATIVE_BINDINGS", "ORDILO_AGENT_PROACTIVE_BINDING", "ORDILO_AGENT_WHATSAPP_BINDINGS"])
    vi.stubEnv(name, job.binding);
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", config.number);
  vi.stubEnv("ORDILO_AGENT_INITIATIVE_MODE", "active");
  vi.stubEnv("ORDILO_AGENT_CALENDAR_BINDING", "0");
  vi.stubEnv("ORDILO_AGENT_ARCHIVE_IDS", "");
  assess.mockReset().mockResolvedValue(proposal);
  current = { revision: rev, sealed: storage(settings) };
  card = null;
  allowed = true;
  schedule = { ...row };
  rpc.mockReset().mockImplementation(async (name, args) => {
    if (name === "wa_proactive_page") return { data: [schedule] };
    if (name === "channel_tasks") return { data: { tasks: [], nextOffset: null } };
    if (name === "wa_memory_read") return { data: current };
    if (name === "wa_agent_context") return { data: card };
    if (name === "wa_memory_save") {
      expect(args).toMatchObject({ expected: current.revision, update_family: false });
      current = { revision: randomUUID(), sealed: args.sealed_value };
      return { data: true };
    }
    if (name === "wa_initiative_guard") return { data: allowed };
    return { data: name === "wa_proactive_claim" };
  });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.useRealTimers(); });

function deadline(ms: number) {
  const controller = new AbortController();
  const timeout = AbortSignal.timeout;
  vi.spyOn(AbortSignal, "timeout").mockImplementation(duration => duration === ms ? controller.signal : timeout(duration));
  return controller;
}

function stalled<T>() {
  let release!: (result: T) => void;
  const wait = new Promise<T>(resolve => { release = resolve; });
  const start = vi.fn(() => wait);
  return { start, release };
}

it("previews a private setting, rejects cancellation and stale taps, saves once and preserves other fields", async () => {
  vi.useFakeTimers({ now: clock });
  const preview = await proposeAdvisor(client, config, job, auth, msg,
    { ...request, subject, operation: "prioritize" }, "de");
  expect(preview.text).toContain(subject);
  expect(preview.buttons).toHaveLength(2);
  expect(rpc.mock.calls.map(([name]) => name)).toEqual(["wa_memory_read"]);
  card = { source: job.event_key, sealed: storeContext(config, job.binding, job.event_key, auth, preview.refs!) };
  const tap = (i: number) => decidePreference(client, config, job, auth,
    { command: "button", text: "", to: config.number, context: "sent", button: preview.buttons![i].id });
  await tap(1);
  expect(current.revision).toBe(rev);
  expect(await tap(0)).toBeNull();
  const saved = decodePersonalBlob(config, key, current.sealed);
  expect(saved).toMatchObject({ tone: "warm", advisor: { ...settings, priority: [subject] } });
  await tap(0);
  expect(rpc.mock.calls.filter(([name]) => name === "wa_memory_save")).toHaveLength(1);
});

it("denies forwarded settings, ungrounded subjects and absent consent", async () => {
  for (const patch of [{ forwarded: true }, { context: "quoted" }, { text: "otro tema" }, { fragmentCount: 2 }]) {
    const reply = await proposeAdvisor(client, config, job, auth, { ...msg, ...patch },
      { ...request, subject, operation: "goal" }, "de");
    expect(reply.buttons).toBeUndefined();
  }
  expect(rpc).not.toHaveBeenCalled();
  schedule.personal_sealed = storage();
  await runProactiveWhatsApp(client, clock, config, sender());
  expect(assess).not.toHaveBeenCalled();
});

it("has no wildcard rollout, respects pauses and refuses revoked or expired evidence before inference", async () => {
  await advise({ pauses: [{ subject: null, through: day }] });
  await advise({ items: [{ subject, kind: "goal", review: "2026-05-05", expires: "2026-05-10" }] });
  await advise({ items: [{ subject, kind: "goal", review: "2025-01-02", expires: "2025-05-10" }] });
  allowed = false;
  await advise();
  allowed = true;
  vi.stubEnv("ORDILO_AGENT_INITIATIVE_BINDINGS", "*");
  await advise();
  expect(assess).not.toHaveBeenCalled();
});

it("guards evaluation separately and never transmits delivery keys or the recipient to the model", async () => {
  const result = await advise({ priority: ["plan"], pauses: [{ subject: "vacaciones", through: day }] });
  const evidence = assess.mock.calls[0][1];
  expect(evidence).toMatchObject({ language: "es", priority: ["plan"], avoid: ["vacaciones"],
    facts: [{ source: "followUp", detail: subject }] });
  for (const value of [job.binding, auth.actor, auth.family, job.subject, config.number]) {
    expect(JSON.stringify(evidence)).not.toContain(value);
  }
  expect(guard("reserve")).toHaveLength(1);
  expect(guard("deliver")).toHaveLength(0);
  allowed = false;
  expect(await result!.claim()).toBe(false);
  expect(guard("deliver")).toHaveLength(0);
});

it.each(["off", "shadow", "briefing", "active"])("keeps the existing digest and adds at most one reviewed note in %s", async mode => {
  vi.stubEnv("ORDILO_AGENT_INITIATIVE_MODE", mode);
  const send = sender();
  await runProactiveWhatsApp(client, clock, config, send);
  expect(send).toHaveBeenCalledTimes(1);
  const include = mode === "briefing" || mode === "active";
  expect(send.mock.calls[0][2].text.includes(proposal.note!)).toBe(include);
  expect(assess).toHaveBeenCalledTimes(mode === "off" ? 0 : 1);
  expect(guard("deliver")).toHaveLength(Number(include));
  expect(rpc.mock.calls.filter(([name]) => name === "wa_proactive_claim")).toHaveLength(Number(!include));
});

it("preserves the base briefing under outages and never starts a model outside the session", async () => {
  assess.mockRejectedValueOnce(Error("offline"));
  const send = sender();
  await runProactiveWhatsApp(client, clock, config, send);
  expect(send.mock.calls[0][2].text).not.toContain(proposal.note!);
  expect(guard("deliver")).toHaveLength(0);
  schedule.last_inbound_at = null;
  await runProactiveWhatsApp(client, clock, config, sender());
  expect(assess).toHaveBeenCalledTimes(1);
});

it("times out a stalled source without a late reservation or model call", async () => {
  const budget = deadline(14000);
  const tasks = stalled<{ data: { tasks: []; nextOffset: null } }>();
  rpc.mockResolvedValueOnce({ data: true }).mockImplementationOnce(tasks.start);
  const pending = advise({ tasks: true });
  await vi.waitFor(() => expect(tasks.start).toHaveBeenCalledOnce());
  budget.abort();
  expect(await pending).toBeUndefined();
  tasks.release({ data: { tasks: [], nextOffset: null } });
  await new Promise(resolve => setImmediate(resolve));
  expect(guard("reserve")).toHaveLength(0);
  expect(assess).not.toHaveBeenCalled();
});

it("keeps the original briefing when revalidation stalls and ignores a late approval", async () => {
  const budget = deadline(14000);
  const recheck = stalled<{ data: boolean }>();
  assess.mockImplementationOnce(async () => {
    rpc.mockImplementationOnce(recheck.start);
    return proposal;
  });
  const send = sender();
  const pending = runProactiveWhatsApp(client, clock, config, send);
  await vi.waitFor(() => expect(recheck.start).toHaveBeenCalledOnce());
  budget.abort();
  expect(await pending).toMatchObject({ morning: 1 });
  recheck.release({ data: true });
  await new Promise(resolve => setImmediate(resolve));
  expect(guard("deliver")).toHaveLength(0);
  expect(send).toHaveBeenCalledOnce();
  expect(send.mock.calls[0][2].text).not.toContain(proposal.note);
});

it("waits for a started atomic claim even when the optional review budget expires", async () => {
  const budget = deadline(14000);
  const delivery = stalled<{ data: boolean }>();
  const extra = await advise();
  rpc.mockResolvedValueOnce({ data: true }).mockImplementationOnce(delivery.start);
  const pending = extra!.claim();
  await vi.waitFor(() => expect(delivery.start).toHaveBeenCalledOnce());
  budget.abort();
  delivery.release({ data: true });
  expect(await pending).toBe(true);
  expect(guard("deliver")).toHaveLength(1);
});

it("does not copy the note into a template on definite session rejection", async () => {
  vi.stubEnv("WHATSAPP_TEMPLATE_BRIEFING", "daily");
  const send = sender().mockResolvedValueOnce({ ok: false, uncertain: false, outsideWindow: true });
  await runProactiveWhatsApp(client, clock, config, send);
  expect(send.mock.calls[0][2].text).toContain(proposal.note);
  expect(send.mock.calls[1][2].template).toBeDefined();
  expect(JSON.stringify(send.mock.calls[1])).not.toContain(proposal.note!);
});

it("skips reservation and inference when only a follow-up review day is available", async () => {
  schedule = { ...row, morning_due: false, nudge_due: true, personal_sealed: storage({ ...settings, level: "timely" }) };
  assess.mockResolvedValueOnce({ ...proposal, delivery: "now", beforeNext: true });
  const send = sender();
  await runProactiveWhatsApp(client, clock, config, send);
  expect(assess).not.toHaveBeenCalled();
  expect(guard("reserve")).toHaveLength(0);
  expect(guard("deliver")).toHaveLength(0);
  expect(send).not.toHaveBeenCalled();
});

it("revalidates the full source snapshot and keeps IDs, calendar titles and document bodies local", async () => {
  const taskId = randomUUID(), doc = randomUUID(), member = randomUUID();
  vi.stubEnv("ORDILO_AGENT_ARCHIVE_IDS", doc);
  vi.stubEnv("ORDILO_AGENT_ARCHIVE_BINDING", job.binding);
  const fields: string[] = [];
  let version = 1;
  const from = (table: string) => {
    const chain = {
      select: (columns: string) => { fields.push(columns); return chain; },
      eq: () => chain, neq: () => chain, in: () => chain, is: () => chain, not: () => chain,
      limit: () => chain, order: () => chain,
      abortSignal: () => ({ data: table === "tasks" ? [
        { id: taskId, assigned_to: member, action_version: version, document_id: doc },
      ] : table === "family_members" ? [{ id: member }] : [
        { id: doc, title: "Viaje escolar", confirmed_at: job.received_at, ocr_text: "PRIVATE" },
      ] }),
    };
    return chain;
  };
  const rpcRead = vi.fn(async (name: string, args: Record<string, unknown>) => {
    if (name === "channel_tasks") return { data: { tasks: [
      { id: taskId, title: "Autorización antes de las 14:00", due_date: day, status: "open" },
      { id: randomUUID(), title: "PRIVATE", due_date: day, status: "done" },
    ], nextOffset: null } };
    return rpc(name, args);
  });
  const reader = { from, rpc: withSignal(rpcRead) } as unknown as Client;
  const prefs: AdvisorSettings = { ...base, level: "timely", tasks: true, documents: true };
  const urgent = () => scheduledSuggestion(reader, config, { ...row, morning_due: false, nudge_due: true,
    personal_sealed: storage(prefs) }, config.number, prefs, "nudge", "10:00");
  assess.mockResolvedValue({ ...proposal, reason: "deadline", delivery: "now", beforeNext: true, support: [1] });
  const first = await urgent();
  const evidence = assess.mock.calls[0][1];
  expect(evidence.facts.map(f => f.source)).toEqual(["task", "document"]);
  expect(evidence.facts[1].day).toBe(day);
  for (const secret of [taskId, doc, member, "PRIVATE"]) expect(JSON.stringify(evidence)).not.toContain(secret);
  expect(fields.join()).not.toMatch(/ocr_text|summary|corrections_text/);
  version++;
  expect(await first!.claim()).toBe(false);
  expect(guard("deliver")).toHaveLength(0);
  expect(await (await urgent())!.claim()).toBe(true);
  expect(guard("deliver")[0][1]).toMatchObject({ p_topic: expect.stringMatching(/^[0-9a-f]{64}$/) });
  // A dated task in support cannot turn an ordinary follow-up into a deadline.
  prefs.items = settings.items;
  expect(await urgent()).toBeUndefined();
  expect(assess.mock.calls.at(-1)?.[1].facts[0].source).toBe("followUp");
  expect(guard("deliver")).toHaveLength(1);
});

it("never expands a missing document allowlist to all family records", async () => {
  const from = vi.fn();
  expect(await collectRecords({ from } as unknown as Client, row, { ...base, documents: true }, day, new AbortController().signal)).toEqual([]);
  expect(from).not.toHaveBeenCalled();
});

function privateAnswer() {
  current.sealed = storage({ ...settings, items: [{ subject, kind: "goal", review: day, expires: "2099-01-01" }] });
  const turn = dialogTurn(client, config, job, auth, msg, { unlinkedFileQuestion: false, transcribed: false });
  const reply: Reply = { private: true, personalLookup: true, text: "Buena idea.", conversational: true,
    memoryRevision: rev, refs: { visible: [], more: false, filter: { match: null, from: null, through: null },
      exchange: { revision: rev, language: "es", question: msg.text, answer: "Buena idea." } } };
  return { turn, reply };
}

it("returns the original private answer when the permission read hangs", async () => {
  const { turn, reply } = privateAnswer();
  const budget = deadline(6500);
  const permission = stalled<{ data: typeof current }>();
  rpc.mockImplementationOnce(permission.start);
  const pending = inlineSuggestion(turn, reply);
  expect(permission.start).toHaveBeenCalledOnce();
  budget.abort();
  expect(await pending).toBe(reply);
  permission.release({ data: current });
  await new Promise(resolve => setImmediate(resolve));
  expect(assess).not.toHaveBeenCalled();
});

it("drops a chat suggestion when the person revokes consent during evaluation", async () => {
  const { turn, reply } = privateAnswer();
  let permitted: boolean | undefined;
  assess.mockImplementationOnce(async (_actor, _input, _signal, authorize) => {
    current = { revision: randomUUID(), sealed: storage() };
    permitted = await authorize();
    return { ...proposal, delivery: "inline", support: [1] };
  });
  expect(await inlineSuggestion(turn, reply)).toBe(reply);
  expect(permitted).toBe(false);
  expect(assess).toHaveBeenCalledOnce();
});

it("attaches an inline suggestion to a private answer only and keeps it out of history", async () => {
  const { turn, reply } = privateAnswer();
  assess.mockResolvedValueOnce({ ...proposal, delivery: "inline", support: [1] });
  const extra = await inlineSuggestion(turn, reply);
  expect(extra.text).toContain(proposal.note);
  expect(extra.refs).toEqual(reply.refs);
  expect(await inlineSuggestion({ ...turn, once: true }, reply)).toBe(reply);
  expect(assess).toHaveBeenCalledTimes(1);
});
