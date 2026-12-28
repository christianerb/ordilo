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
import { digest, seal } from "../config";
import { storeContext, readContext } from "../context";
import { decidePreference, timeline, proposeSchedule } from "../preferences";
import type { Inbound } from "../messages";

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
    "Urlaub 05.03-07.03.2027, danach um 08 - 12.30 Uhr Training",
    "Am 1.2.27 von 9:00-17:30 Uhr war ich im Museum.",
    "Offen von 15.30 - 17.30 Uhr am 3. 4. 2027",
    "Am 12. März 2027 15:30 Uhr geht es los.",
    "2027-03-12 15:30 Treffen, 2027-03-12T18:00 Abfahrt",
    "On 12/31/2027 at 11:30 we leave.",
    "Von 2019 bis 2023 haben wir in Bremen gewohnt, seit 2024 in Köln.",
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
  ])("refuses %s", (text) => expect(check(text)).toBe(false));
});
