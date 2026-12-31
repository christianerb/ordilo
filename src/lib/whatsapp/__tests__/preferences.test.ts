// @vitest-environment node
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { activeEpisodes, prepareEpisode, applyEpisode, type EpisodeQuery } from "@/lib/agent/episodes";
import {
  compactMemory,
  splitMemory,
  mergeMemory,
  personalMemorySchema,
  sharedFamilyMemorySchema,
} from "@/lib/agent/memory";

import { decodePersonalBlob, memoryKey } from "../memory";
import { digest, open, seal } from "../config";
import { storeContext, readContext } from "../context";
import { decidePreference, timeline, proposeSchedule, proposeStyle } from "../preferences";
import { scheduleDefaults } from "../proactive-schedule";
import * as assistant from "@/lib/agent/assistant";
import * as consent from "@/lib/ai/consent";
import { shouldStageLearning } from "../inbox";
import { transcribeNote } from "../voice";
import { drainWhatsApp } from "../worker";
import type { Inbound, Reply } from "../messages";

vi.mock("../voice", () => ({ transcribeNote: vi.fn() }));

const config = {
  version: "v27.0",
  access: "",
  secret: "",
  phoneId: "123",
  number: "49123456789",
  verify: "",
  key: randomBytes(32).toString("hex"),
};
const auth = { actor: randomUUID(), family: randomUUID(), scopes: ["tasks.read", "tasks.propose"] };
const job = {
  id: 1,
  lease: randomUUID(),
  binding: randomUUID(),
  received_at: "2026-03-20T10:00:00Z",
  event_key: digest(config, "inbound", "a"),
};
const now = new Date(job.received_at);
const defaults = {
  morning_enabled: false,
  morning_time: "07:30",
  weekly_enabled: false,
  weekly_day: 0,
  weekly_time: "18:00",
  nudges_enabled: false,
  timezone: "Europe/Berlin",
};
type Schedule = typeof defaults;
const raw = "Noch offen nur für mich: Vielleicht ziehe ich nach Sevilla.";
const msg: Inbound = { command: "text", text: raw, to: config.number, messageId: "a" };
const query: EpisodeQuery = {
  language: "de",
  action: "save",
  permission: "explicit",
  category: "open",
  text: "Vielleicht ziehe ich nach Sevilla.",
  anchor: null,
  days: null,
};
const key = memoryKey(job.binding, auth);
const rpc = vi.fn();
const client = { rpc } as unknown as Parameters<typeof timeline>[0];
const previous = { version: 1, notes: ["Alte Notiz"], privateNotes: ["vertraulich"] };
const base = { revision: randomUUID(), sealed: seal(config, key, previous), family_revision: randomUUID() };
let row = { ...base };
let record: { source: string; sealed: string } | null;
let latest: boolean;
let cipher: string | undefined;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  for (const name of [
    "ORDILO_AGENT_WHATSAPP",
    "ORDILO_AGENT_LOOP",
    "ORDILO_AGENT_WHATSAPP_BINDINGS",
    "ORDILO_AGENT_PROACTIVE_BINDING",
  ])
    vi.stubEnv(name, "1");
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", config.number);
  row = { ...base };
  latest = true;
  record = null;
  cipher = undefined;
  rpc.mockReset().mockImplementation((name, args) => {
    if (name === "wa_memory_read") return { data: row };
    if (name === "wa_agent_context") return { data: args.reply_to || latest ? record : null };
    expect(name).toBe("wa_memory_save");
    expect(args).toMatchObject({ expected: row.revision, update_family: false });
    expect(args).not.toHaveProperty("family_sealed");
    expect(JSON.stringify(args)).not.toContain("Sevilla");
    cipher = args.sealed_value;
    row = { ...row, revision: randomUUID(), sealed: args.sealed_value };
    return { data: true };
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
async function preview() {
  const result = await timeline(client, config, job, auth, msg, query);
  expect(result.text).toContain("Noch offen");
  expect(result.buttons?.[0].title).toBe("Speichern");
  record = {
    source: job.event_key,
    sealed: storeContext(config, job.binding, job.event_key, auth, result.refs!),
  };
  expect(record.sealed).not.toContain("Sevilla");
  expect(readContext(config, job.binding, auth, record)).toBeUndefined();
  expect(cipher).toBeUndefined();
  return { command: "button" as const, text: "", to: msg.to, context: "sent", button: result.buttons![0].id };
}

it("saves personal evidence only after a bound tap and preserves unsplit legacy notes", async () => {
  const tap = await preview();
  await expect(decidePreference(client, config, job, auth, tap)).resolves.toBeNull();
  const personal = decodePersonalBlob(config, key, cipher!);
  expect(personal).toMatchObject(previous);
  expect(personal?.episodes?.[0]).toMatchObject({
    text: query.text,
    category: "open",
    source: job.event_key,
  });
  const merged = mergeMemory(personal, null);
  const parts = splitMemory(merged);
  expect(personalMemorySchema.parse(parts.personal).episodes).toEqual(personal?.episodes);
  expect(JSON.stringify(parts.shared)).not.toContain("Sevilla");
  expect(sharedFamilyMemorySchema.safeParse({ ...parts.shared, episodes: personal?.episodes }).success).toBe(
    false,
  );
  expect(mergeMemory(null, parts.shared).episodes).toBeUndefined();
  expect(() =>
    decodePersonalBlob(config, memoryKey(job.binding, { ...auth, actor: randomUUID() }), cipher!),
  ).toThrow();
  const expiry = new Date(now.getTime() + 42 * 86400000);
  expect(compactMemory(merged, expiry).episodes).toEqual([]);
  expect(activeEpisodes(personal?.episodes, expiry)).toEqual([]);
  expect(activeEpisodes(personal?.episodes, new Date(expiry.getTime() - 1))).toHaveLength(1);
  await decidePreference(client, config, job, auth, tap);
  expect(rpc.mock.calls.filter(([name]) => name === "wa_memory_save")).toHaveLength(1);
});
it("never delivers the old value in a preview after the original expiration", async () => {
  await decidePreference(client, config, job, auth, await preview());
  const expires = now.getTime() + 42 * 86400000;
  vi.setSystemTime(expires - 1000);
  const review = await timeline(client,config,job,auth,{...msg,text:"Forget Sevilla"},
    {...query,action:"forget",anchor:"Sevilla",text:null});
  expect(review.text).toContain("Sevilla");
  expect(review.expires).toEqual(new Date(expires).toISOString());
  expect(review.refs?.preference?.expires).toBe(review.expires);
});

it.each(["recipient", "other", "scope", "revision", "cancel", "stale", "expired", "tamper", "forwarded"])(
  "rejects a changed or untrusted decision (%s)",
  async (change) => {
    const tap = await preview();
    if (change === "revision") row.revision = randomUUID();
    if (change === "stale") latest = false;
    if (change === "expired") vi.advanceTimersByTime(600001);
    if (change === "tamper") tap.button += "0";
    if (change === "recipient") vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", "0");
    if (change === "cancel")
      tap.button =
        "preference:" + digest(config, "private-preference", JSON.stringify([job.event_key, false]));
    const access =
      change === "scope"
        ? { ...auth, scopes: ["tasks.read"] }
        : change === "other"
          ? { ...auth, actor: randomUUID() }
          : auth;
    const response = await decidePreference(client, config, job, access, {
      ...tap,
      forwarded: change === "forwarded",
    });
    expect(response?.text).not.toContain("Sevilla");
    expect(cipher).toBeUndefined();
  },
);
it("can correct, retrieve and forget without reviving or extending an old episode", () => {
  const original = prepareEpisode(query, raw, [], null, job.event_key, now).change!;
  const entries = applyEpisode(original, [], null, now)!;
  const later = new Date(now.getTime() + 7000);
  const correction = "Korrigiere im Verlauf: Sevilla -> Vielleicht ziehe ich nach Granada.";
  const change = prepareEpisode(
    { ...query, action: "replace", anchor: "Sevilla", text: "Vielleicht ziehe ich nach Granada." },
    correction,
    entries,
    row.revision,
    "d".repeat(64),
    later,
  ).change!;
  expect(change.next?.expires).toBe(entries[0].expires);
  expect(change.next?.correctedFrom).toBe(entries[0].recorded);
  expect(change.next?.category).toBe("open");
  const changed = applyEpisode(change, entries, row.revision, later)!;
  expect(JSON.stringify(changed)).not.toContain("Sevilla");
  const find = (anchor: string, action: "forget" | "find" = "find") =>
    prepareEpisode(
      { ...query, action, anchor, text: null },
      "🔎 " + anchor,
      changed,
      row.revision,
      "c".repeat(64),
      later,
    );
  expect(find("Granada").found?.text).toContain("Granada");
  expect(find("Sevilla").error).toBe("missing");
  expect(find("Gran").error).toBe("missing");
  const remove = find("Granada", "forget").change!;
  expect(applyEpisode(remove, changed, row.revision, later)).toEqual([]);
  expect(applyEpisode(change, [], row.revision, later)).toBeUndefined();
});
it.each(["mail@test.de", "https://example.org", "12345", "Geht an Alex", "wort"])(
  "does not accept unrelated, secret or partial evidence %s",
  (text) => {
    const current =
      text === "Geht an Alex" ? raw : "Erlebnis nur für mich: " + (text === "wort" ? "Stichwort" : text);
    expect(prepareEpisode({ ...query, text }, current, [], null, job.event_key, now).change).toBeUndefined();
  },
);
it.each(["sensitive", "unclear"] as const)("refuses %s data before reading memory", async (permission) => {
  expect((await timeline(client, config, job, auth, msg, { ...query, permission })).buttons).toBeUndefined();
  expect(rpc).not.toHaveBeenCalled();
});
it("can retain a non-Latin quotation, but never guesses which of two entries to replace", () => {
  const text = "次の旅は京都に行く。";
  const first = prepareEpisode(
    { ...query, text, language: "ja", category: "decision" },
    text,
    [],
    null,
    job.event_key,
    now,
  ).change!;
  const entries = applyEpisode(first, [], null, now)!;
  const second = prepareEpisode(
    { ...query, text: "京都の話。", language: "ja" },
    "京都の話。",
    entries,
    null,
    "a".repeat(64),
    now,
  ).change!;
  const both = applyEpisode(second, entries, null, now)!;
  const lookup = { ...query, action: "find" as const, anchor: "京都", text: null, language: "ja" };
  expect(prepareEpisode(lookup, "京都", both, null, "d".repeat(64), now).error).toBe("ambiguous");
  expect(prepareEpisode(lookup, "京都", entries, null, "d".repeat(64), now).found?.text).toBe(text);
});

it.each(["first", "change", "stale", "revoked"] as const)(
  "previews effective times, then updates only an unchanged schedule · %s",
  async (mode) => {
    const settings = {
      morning_enabled: false,
      morning_time: "07:30",
      weekly_enabled: false,
      weekly_day: 3,
      weekly_time: "18:34",
      nudges_enabled: false,
      timezone: "Europe/Berlin",
    };
    const current = mode === "first" ? null : settings;
    const result = { maybeSingle: () => ({ data: mode === "stale" ? null : { binding: job.binding } }) };
    const match = vi.fn(() => ({ select: () => result }));
    const update = vi.fn(() => ({ eq: () => ({ match }) }));
    const upsert = vi.fn(() => ({ select: () => result }));
    const db = {
      rpc,
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: () => ({ data: current }) }) }),
        update,
        upsert,
      }),
    } as unknown as typeof client;
    const review = await proposeSchedule(db, config, job, auth, msg, { kind: "weekly", enabled: true });
    expect(review.text).toContain(current ? "Mittwoch um 18:34" : "Sonntag um 18:00");
    expect(review.text).toContain(settings.timezone);
    expect(review.buttons?.[0].title).toBe("Einschalten");
    record = {
      source: job.event_key,
      sealed: storeContext(config, job.binding, job.event_key, auth, review.refs!),
    };
    expect(update).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
    if (mode === "revoked") vi.stubEnv("ORDILO_AGENT_PROACTIVE_BINDING", "0");
    const reply = await decidePreference(db, config, job, auth, {
      command: "button",
      text: "",
      to: msg.to,
      context: "sent",
      button: review.buttons![0].id,
    });
    if (mode === "revoked") {
      expect(update).not.toHaveBeenCalled();
      expect(upsert).not.toHaveBeenCalled();
      return;
    }
    if (mode === "first") {
      expect(upsert).toHaveBeenCalledWith(
        expect.objectContaining({ weekly_enabled: true, weekly_day: 0, weekly_time: "18:00" }),
        { onConflict: "binding", ignoreDuplicates: true },
      );
      expect(update).not.toHaveBeenCalled();
    } else {
      expect(match).toHaveBeenCalledWith(settings);
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({ weekly_enabled: true, weekly_time: "18:34", weekly_day: 3 }),
      );
      expect(update.mock.calls[0]).not.toContainEqual(expect.objectContaining({ morning_enabled: false }));
      expect(upsert).not.toHaveBeenCalled();
    }
    expect(reply?.text).toContain(mode === "stale" ? "geändert" : "Wochenbriefing");
  },
);

// A stored row with the same compare-and-set semantics as the table.
function scheduleStore(initial: Schedule | null) {
  const state = { row: initial && { ...initial }, writes: 0, failReads: false };
  const write = (next: Partial<Schedule>) => {
    state.writes++;
    state.row = { ...defaults, ...state.row, ...next };
    return { binding: job.binding };
  };
  const once = (data: () => unknown) => ({ select: () => ({ maybeSingle: async () => ({ data: data() }) }) });
  const from = () => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => (state.failReads ? { error: Error("offline") } : { data: state.row && { ...state.row } }),
      }),
    }),
    update: (patch: Partial<Schedule>) => ({
      eq: () => ({
        match: (expected: Partial<Schedule>) =>
          once(() =>
            state.row && Object.entries(expected).every(([k, v]) => state.row![k as keyof Schedule] === v)
              ? write(patch)
              : null,
          ),
      }),
    }),
    upsert: (row: Schedule, options?: { ignoreDuplicates?: boolean }) =>
      options?.ignoreDuplicates ? once(() => (state.row ? null : write(row))) : { error: write(row) && null },
  });
  return { state, db: { rpc, from } as unknown as typeof client };
}
async function schedulePreview(db: typeof client, cmd: Parameters<typeof proposeSchedule>[5]) {
  const review = await proposeSchedule(db, config, job, auth, msg, cmd);
  record = { source: job.event_key, sealed: storeContext(config, job.binding, job.event_key, auth, review.refs!) };
  return { command: "button" as const, text: "", to: msg.to, context: "sent", button: review.buttons![0].id };
}

it.each(["first", "change"] as const)("confirms a committed setting again when the job is retried · %s", async (mode) => {
  const { db, state } = scheduleStore(mode === "first" ? null : defaults);
  const tap = await schedulePreview(db, { kind: "morning", enabled: true, time: "06:45" });
  const first = await decidePreference(db, config, job, auth, tap);
  expect(first?.text).toContain("06:45");
  const saved = { ...state.row };
  expect(await decidePreference(db, config, job, auth, tap)).toEqual(first);
  expect(state.writes).toBe(1);
  expect(state.row).toEqual(saved);
});

it.each(["first", "change"] as const)("leaves a later change alone when an earlier tap is retried · %s", async (mode) => {
  const { db, state } = scheduleStore(mode === "first" ? null : defaults);
  const tap = await schedulePreview(db, { kind: "morning", enabled: true, time: "06:45" });
  await decidePreference(db, config, job, auth, tap);
  state.row!.morning_time = "08:00";
  expect((await decidePreference(db, config, job, auth, tap))?.text).toContain("haben sich geändert");
  expect(state).toMatchObject({ writes: 1, row: { morning_enabled: true, morning_time: "08:00" } });
});

it("retries the job when the committed setting cannot be read", async () => {
  const { db, state } = scheduleStore(defaults);
  const tap = await schedulePreview(db, { kind: "nudges", enabled: true });
  await decidePreference(db, config, job, auth, tap);
  state.row!.timezone = "Europe/Vienna";
  // A stale compare-and-set now needs just one read to verify a retry.
  state.failReads = true;
  await expect(decidePreference(db, config, job, auth, tap)).rejects.toThrow("Schedule unavailable");
  expect(state.writes).toBe(1);
});

it("uses the database defaults for a new schedule", () => {
  expect(defaults).toMatchObject(scheduleDefaults);
});

it.each(["Morgenbriefing an 7:30", "Please send the daily digest at 7:30", "Activa el resumen de las 7:30"])(
  "keeps a schedule preview out of household learning in any language · %s", async text => {
    const { db } = scheduleStore(defaults);
    const input = { ...msg, text };
    const review = await proposeSchedule(db, config, job, auth, input, { kind: "morning", enabled: true, time: "07:30" });
    expect(review.buttons).toHaveLength(2);
    expect(shouldStageLearning(job, input, review)).toBe(false);
  });

it("offers a spoken setting only for a transcript marked by the server", async () => {
  const { db, state } = scheduleStore(defaults);
  const spoken: Inbound = { command: "text", text: "Morgenbriefing an", to: msg.to };
  const cmd = { kind: "morning", enabled: true } as const;
  const propose = (note: Inbound, transcribed?: boolean, access = auth) =>
    proposeSchedule(db, config, job, access, note, cmd, undefined, transcribed);
  expect((await propose(spoken, true)).buttons?.[0].title).toBe("Einschalten");
  for (const extra of [{ forwarded: true }, { context: "quote" }, { afterFile: randomUUID() }])
    expect((await propose({ ...spoken, ...extra }, true)).buttons).toBeUndefined();
  expect((await propose(spoken)).buttons).toBeUndefined();
  expect((await propose(spoken, true, { ...auth, scopes: ["tasks.read"] })).buttons).toBeUndefined();
  expect((await timeline(db, config, job, auth, { ...spoken, text: raw }, query)).buttons).toBeUndefined();
  expect(state.writes).toBe(0);
});

it("changes a dictated setting only after the tap and still turns it off by voice", async () => {
  const { db, state } = scheduleStore(defaults);
  for (const [name, value] of Object.entries({
    APP_SECRET: "a".repeat(64),
    VERIFY_TOKEN: "a".repeat(64),
    ACCESS_TOKEN: "a".repeat(64),
    DATA_KEY: config.key,
    NUMBER: config.number,
    PHONE_NUMBER_ID: config.phoneId,
    GRAPH_VERSION: config.version,
  }))
    vi.stubEnv("WHATSAPP_" + name, value);
  vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING", "0");
  vi.stubEnv("BILLING_ENTITLEMENTS_ENABLED", "0");
  vi.spyOn(consent, "hasAiDataSharingConsent").mockResolvedValue(true);
  const interpret = vi.spyOn(assistant, "converse").mockResolvedValueOnce({
    proactiveCommand: { kind: "morning", enabled: true }, cardLanguage: "de",
  });
  vi.spyOn(console, "info").mockImplementation(() => {});
  const replies: Reply[] = [];
  let queue: unknown[] = [];
  rpc.mockImplementation((name, args) => {
    if (name === "wa_reserve") return { data: {} };
    if (name === "wa_revision_sources") return { data: [] };
    if (name === "wa_claim_job") return { data: queue.shift() ?? null };
    if (name === "wa_authority") return { data: auth };
    if (name === "wa_memory_read") return { data: row };
    if (name === "wa_agent_context") return { data: record };
    if (name === "wa_agent_outbox") record = { source: job.event_key, sealed: args.sealed };
    else expect(name).toBe("wa_finish");
    expect(args.outcome).not.toBe("retry");
    replies.push(open(config, "outbox:" + job.event_key, args.content) as Reply);
    return { data: true };
  });
  const schedules = db.from;
  const live = {
    rpc,
    from: () => ({
      ...schedules("wa_proactive_schedules"),
      // Refreshing the recipient on every inbound message is not a setting.
      update: (patch: Partial<Schedule>) => {
        const update = schedules("wa_proactive_schedules").update(patch as never);
        return { eq: () => {
          if (patch.morning_enabled === false) {
            state.writes++;
            Object.assign(state.row!, patch);
            return { error: null };
          }
          return Object.keys(patch).length > 3 ? update.eq("binding", job.binding) : { data: null };
        } };
      },
    }),
  } as unknown as typeof client;
  const receive = async (note: Omit<Inbound, "to">) => {
    queue = [{ ...job, subject: digest(config, "sender", msg.to), phase: "inbox", payload: seal(config, "inbox:" + job.event_key, { ...note, to: msg.to }) }];
    await drainWhatsApp(live);
    return replies.at(-1)!;
  };
  const voice = { id: "123", mime_type: "audio/ogg" as const, sha256: "a".repeat(64) };
  const speak = (text: string, extra: Partial<Inbound> = {}) => {
    vi.mocked(transcribeNote).mockResolvedValueOnce({ text });
    return receive({ command: "other", text: "", voice, messageId: "a", ...extra });
  };

  const review = await speak("Morgenbriefing an");
  expect(interpret).toHaveBeenCalledWith(expect.objectContaining({ text: "Morgenbriefing an", allowProactive: true }));
  expect(shouldStageLearning(job, { command: "other", voice }, review, "Morgenbriefing an")).toBe(false);
  expect(review.text).toContain("07:30");
  expect(state).toMatchObject({ writes: 0, row: { morning_enabled: false } });
  const saved = await receive({ command: "button", text: "", context: "sent", button: review.buttons![0].id, messageId: "b" });
  expect(saved.text).toContain("07:30");
  expect(state).toMatchObject({ writes: 1, row: { morning_enabled: true, morning_time: "07:30" } });

  expect((await speak("Morgenbriefing aus.")).text).toContain("ist aus");
  expect(interpret).toHaveBeenCalledTimes(1);
  expect(state).toMatchObject({ writes: 2, row: { morning_enabled: false } });
});

describe("numbers in a private entry", () => {
  const check = (text: string) => {
    const { change } = prepareEpisode({ ...query, text }, "Merk: " + text, [], null, job.event_key, now);
    // Saving and applying must agree, including for a preview stored before.
    const next = { ...prepareEpisode(query, raw, [], null, job.event_key, now).change!.next!, text };
    const applied = applyEpisode({ kind: "episode", language: "de", expected: null, previous: null, next }, [], null, now);
    expect(!!applied).toBe(!!change);
    return !!change;
  };
  it.each([
    "Am 12.03.2027 um 15:30 Uhr ziehen wir um.",
    "Am 12.03.2027 15.30 Uhr ist die Übergabe.",
    "Am 12.03.2027 15:30 fahren 120 Leute mit.",
    "Der Umzug ist am 12.03.2027 15.30.",
    "Wir sind vom 12.03.2027 bis 14.03.2027 weg.",
    "Wir sind vom 12.03.2027-14.03.2027 weg.",
    "Urlaub 05.03. - 07.03.2027 und 02.-09.10.2027",
    "Urlaub 12.03-14.03",
    "Urlaub 12.03 – 14.03. in Rom",
    "Urlaub 12.03-14.03, 1200 Euro bezahlt",
    "Urlaub 05.03-07.03.2027, danach um 08 - 12.30 Uhr Training",
    "Am 1.2.27 von 9:00-17:30 Uhr war ich im Museum.",
    "Offen von 15.30 - 17.30 Uhr am 3. 4. 2027",
    "Am 12. März 2027 15:30 Uhr geht es los.",
    "2027-03-12 15:30 Treffen, 2027-03-12T18:00 Abfahrt",
    "On 12/31/2027 at 11:30 we leave.",
    "Von 2019 bis 2023 haben wir in Bremen gewohnt, seit 2024 in Köln.",
    "Die Seminare laufen 2024, 2025, 2026 gut.",
    "Wir zahlen 3.500, 4.200, 5.100 Euro.",
    "Das Schuljahr 2026/2027 war schön.",
    "Am 12.03.2027 1200 Euro und am 14.03.2027 1.250,50 Euro bezahlt",
    "Das Haus kostet 1.250.000 Euro, die Küche 12.345,67 €.",
    "Die Miete liegt am 01.02.2027 bei 1000-1500 Euro.",
    "Ich mag 3 Kaffee, 2 Tees und 40 Minuten Ruhe.",
  ])("keeps %s", (text) => expect(check(text)).toBe(true));
  it.each([
    "Anna hat die 0170 1234567.",
    "Anna hat die 0170 12 34 56 78.",
    "Anna hat die 0170/123 45 67.",
    "Anna hat die 0170-123-4567.",
    "Anna hat die 030.123.45.67.",
    "Anna hat die +49 170 123 45 67.",
    "Anna hat die +49 (0)170 1234 567.",
    "Anna hat die (040) 123 45 67.",
    "Anna hat die 555 1234.",
    "Anna hat die 0170\u200b123\u200b4567.",
    "Anna hat die 0170, dann 123, dann 4567.",
    "Am 12.03.2027 0170 12 34 56 anrufen",
    "Am 12.03.2027 um 15:30 Uhr 0170/123 45 67 anrufen",
    "0170 123 4567, 12.03.2027",
    "Ruf 12.34-56.78 an",
    "Ruf 12.03-14.03 567 89 an",
    "Anna hat die 01.76.12.34.56.78.",
    "Anna hat die 0176.12.11.1998.",
    "Anna hat die 0176 12.11.1998.",
    "Anna hat die 0 176 12.11.1998.",
    "Anna hat die +49 12.11.1998.",
    "Anna hat die 01 76 12.11.19 98.",
    "Anna hat die 01.12.1970 345.",
    "Anna hat die 01.12.1970-34-56.",
    "Anna hat die 0151 23:45 67.",
    "Anna hat die 01:51:23:45:67.",
    "Anna hat die 0170 2019 2020.",
    "Anna hat die 0170 1234 Euro.",
    "Anna hat die 45.67.8901.",
    "Mein Konto ist DE89 3704 0044 0532 0130 00.",
    "Mein Konto ist de89 3704 0044 0532 0130 00.",
    "Die Karte ist 4111 1111 1111 1111.",
    "Der Code ist A1B2C3D4E5F6G7H8I9.",
    "Der Code ist 48213.",
    "Die PIN 12.03.2027 ist neu.",
    "Meine Nummer 151, 234, 567, 89.",
    "Die Karte ist 4111, 1111, 1111, 1111.",
    "Die Nummer 4111 | 1111 | 1111 | 1111.",
    "Meine Nummer ۰۱۷۱ ۲۳۴ ۵۶۷۸.",
    "Die Karte ist ４１１１ １１１１ １１１１ １１１１.",
    "49, 176, 1998, 2001",
    "151, 234, 1988, 2001, 55",
  ])("refuses %s", (text) => expect(check(text)).toBe(false));
});

describe("personal response style", () => {
  const change = { length: "short", tone: "warm", emoji: "avoid" } as const;
  const direct = { ...msg, text: "Désormais, réponds-moi brièvement, avec chaleur et sans émojis." };
  async function offer(changes: Parameters<typeof proposeStyle>[5] = change) {
    const result = await proposeStyle(client, config, job, auth, direct, changes, "de");
    record = { source: job.event_key, sealed: storeContext(config, job.binding, job.event_key, auth, result.refs!) };
    expect(result.memoryRevision).toBe(row.revision);
    expect(result.refs?.preference?.action).toEqual({ kind: "style", changes, expected: row.revision });
    expect(JSON.stringify(result)).not.toContain("Désormais");
    return { result, tap: { command: "button" as const, text: "", to: msg.to, context: "sent", button: result.buttons![0].id } };
  }
  it("uses the same personal snapshot for delivery and confirmation, including the first preview", async () => {
    const { result } = await offer();
    expect(result.conversational).toBe(true);
    expect(result.memoryRevision).toBe(base.revision);
    row.revision = randomUUID();
    expect(result.memoryRevision).not.toBe(row.revision);
    rpc.mockResolvedValueOnce({ data: { revision: null } });
    const first = await proposeStyle(client, config, job, auth, direct, change, "de");
    expect(first.memoryRevision).toBeUndefined();
    expect(first.refs?.preference?.action.expected).toBeNull();
  });
  it("shows all changes and saves only the speaker's settings on a matching tap", async () => {
    const { result, tap } = await offer();
    expect(result.text).toContain("Ohne Emojis");
    expect(result.text).toContain("Kurz");
    expect(result.text).toContain("Locker");
    expect(cipher).toBeUndefined();
    await expect(decidePreference(client, config, job, auth, tap)).resolves.toBeNull();
    expect(decodePersonalBlob(config, key, cipher!)).toMatchObject({ ...previous, tone: "warm", short: true, emojis: false });
    const restore = await offer({ tone: "default", length: null, emoji: "default" });
    await expect(decidePreference(client, config, job, auth, restore.tap)).resolves.toBeNull();
    expect(decodePersonalBlob(config, key, cipher!)).toEqual({ ...previous, short: true });
    expect(rpc.mock.calls.every(([, args]) => !args.update_family)).toBe(true);
  });
  it.each(["changed", "cancel", "forged", "expired"])("rejects a %s style decision", async mode => {
    const { result, tap } = await offer();
    if (mode === "changed") row.revision = randomUUID();
    if (mode === "cancel") tap.button = result.buttons![1].id;
    if (mode === "forged") tap.button += "x";
    if (mode === "expired") vi.advanceTimersByTime(600001);
    await decidePreference(client, config, job, auth, tap);
    expect(cipher).toBeUndefined();
  });
  it("denies forwarded, quoted and read-only messages before memory access", async () => {
    for (const [candidate, scope] of [
      [{ ...direct, forwarded: true }, auth],
      [{ ...direct, context: "sent" }, auth],
      [direct, { ...auth, scopes: ["tasks.read"] }],
    ] satisfies [Inbound, typeof auth][]) {
      expect((await proposeStyle(client, config, job, scope, candidate, change, "de")).buttons).toBeUndefined();
    }
    expect(rpc).not.toHaveBeenCalled();
  });
});
