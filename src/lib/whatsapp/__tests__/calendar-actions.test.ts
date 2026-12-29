import { expect, it, vi } from "vitest";
import { calendarAction, parseGermanCalendarDate, pendingCalendar, proposeCalendarAction, reviseCalendar } from "../calendar-actions";
import { calendarFollowUp } from "../calendar-followup";
import { open, type Config } from "../config";

const config: Config = {
  access: "access-token",
  secret: "app-secret",
  phoneId: "phone-id",
  number: "491700000000",
  verify: "verify-token",
  version: "v23.0",
  key: "07".repeat(32),
};
const job = {
  id: 42,
  lease: "00000000-0000-4000-8000-000000000001",
  event_key: "a".repeat(64),
  received_at: "2026-12-16T12:00:00Z",
};
const family = "00000000-0000-4000-8000-000000000002";

function makeClient(events: unknown[] = [], rpcResult: Record<string, unknown> = { prepare: "prepared", apply: "created" }) {
  let savedCipher = "";
  const rpc = vi.fn(async (_fn: string, args: { operation: string; cipher?: string }) => {
    if (args.operation === "prepare") {
      savedCipher = args.cipher ?? "";
      return { data: rpcResult.prepare, error: null };
    }
    if (args.operation === "read") return { data: savedCipher || null, error: null };
    if (args.operation === "apply") return { data: rpcResult.apply, error: null };
    return { data: rpcResult[args.operation] ?? null, error: null };
  });
  const from = vi.fn(() => ({
    select: () => ({
      eq: () => ({
        lte: () => ({
          or: () => ({
            limit: () => ({
              abortSignal: async () => ({ data: events, error: null }),
            }),
          }),
        }),
      }),
    }),
  }));
  return { client: { rpc, from } as unknown as Parameters<typeof calendarAction>[0], rpc, getSavedCipher: () => savedCipher };
}

it("parses relative, full, short, rollover and leap-day German calendar dates", () => {
  const now = "2026-12-16T12:00:00Z";
  expect(parseGermanCalendarDate("heute", now)).toBe("2026-12-16");
  expect(parseGermanCalendarDate("morgen", now)).toBe("2026-12-17");
  expect(parseGermanCalendarDate("übermorgen", now)).toBe("2026-12-18");
  expect(parseGermanCalendarDate("5.5.2027", now)).toBe("2027-05-05");
  expect(parseGermanCalendarDate("22.12.", now)).toBe("2026-12-22");
  expect(parseGermanCalendarDate("5.5.", now)).toBe("2027-05-05");
  expect(parseGermanCalendarDate("29.02.", now)).toBe("2028-02-29");
  expect(parseGermanCalendarDate("29.02.", "2028-03-01T12:00:00Z")).toBe("2032-02-29");
  expect(parseGermanCalendarDate("31.02.", now)).toBe("");
});

it("supports übermorgen and short dates in direct Termin commands and confirms via signed button", async () => {
  const { client, getSavedCipher } = makeClient([]);
  const proposal = await calendarAction(client, config, job, {
    command: "text",
    to: "491701234567",
    text: "Termin Zahnarzt übermorgen um 15 Uhr",
  }, family);
  expect(proposal?.text).toContain("Soll ich „Zahnarzt“ am 18.12.2026 von 15:00 bis 16:00 Uhr eintragen?");
  expect(proposal?.buttons?.map(b => b.title)).toEqual(["Eintragen", "Abbrechen"]);
  expect(open(config, "calendar:" + job.event_key, getSavedCipher())).toMatchObject({
    action: "create",
    title: "Zahnarzt",
    day: "2026-12-18",
    start: "15:00",
    end: "16:00",
  });

  const confirmed = await calendarAction(client, config, job, {
    command: "button",
    to: "491701234567",
    text: "Eintragen",
    button: proposal!.buttons![0].id,
    context: "wamid.sent-1",
  }, family);
  expect(confirmed?.text).toBe("Steht im Familienkalender.");
});

it("proposes natural-language calendar actions with overlap checks and rejects invalid end times", async () => {
  const overlapRow = {
    id: "00000000-0000-4000-8000-000000000099",
    starts_on: "2026-12-18",
    ends_on: "2026-12-18",
    recurrence: "none",
    recurrence_until: null,
    recurrence_exceptions: [],
    all_day: false,
    starts_time: "15:00:00",
    ends_time: "16:00:00",
  };
  const { client } = makeClient([overlapRow]);
  const reply = await proposeCalendarAction(client, config, job, family, {
    action: "create",
    title: "Schwimmkurs",
    day: "2026-12-18",
    start: "15:30",
    end: "16:30",
    repeat: "weekly",
  });
  expect(reply.text).toContain("Ich prüfe nur den ersten Termin der Serie.");
  expect(reply.text).toContain("schon ein Termin im Familienkalender");
  expect(reply.text).toContain("„Schwimmkurs“ am 18.12.2026 von 15:30 bis 16:30 Uhr, wöchentlich eintragen?");
  expect(reply.buttons?.map(b => b.title)).toEqual(["Eintragen", "Abbrechen"]);

  const invalid = await proposeCalendarAction(client, config, job, family, {
    action: "create",
    title: "Spät",
    day: "2026-12-18",
    start: "23:30",
    end: null,
  });
  expect(invalid.buttons).toBeUndefined();
  expect(invalid.text).toContain("Von wann bis wann geht „Spät“ am 18.12.2026?");
});

it("keeps Mila's birthday through short corrections and only applies the latest signed preview", async () => {
  const { client, rpc } = makeClient();
  let active: { source: string; cipher: string; sent: string } | undefined;
  let current = job;
  const operations: string[] = [];
  rpc.mockImplementation(async (name, args: { operation: string; cipher?: string; source_key?: string; reply_to?: string }) => {
    expect(name).toBe("wa_calendar");
    operations.push(args.operation);
    if (args.operation === "followup") return { data: active ? JSON.stringify(active) : null, error: null };
    if (args.operation !== "prepare" && (!active || active.source !== args.source_key)) return { data: null, error: null };
    if (args.operation === "prepare" || args.operation === "revise") {
      active = { source: current.event_key, cipher: args.cipher!, sent: "sent-" + current.id };
      return { data: "prepared", error: null };
    }
    if (args.operation === "read") return { data: active?.cipher, error: null };
    if (args.operation !== "apply") throw Error("Unexpected operation");
    expect(open(config, "calendar:" + active!.source, active!.cipher)).toMatchObject({
      action: "create", title: "Bouldern zu Milas Geburtstag", day: "2027-04-12", start: "11:30", end: "14:30",
    });
    active = undefined;
    return { data: "created", error: null };
  });
  const send = (text: string, button?: string, context?: string) => {
    current = { ...job, id: current.id + 1, event_key: (current.id + 1).toString(16).padStart(64, "0") };
    return calendarAction(client, config, current, { command: button ? "button" : "text", to: config.number, text, button, context }, family);
  };
  // The dialog resolved "Ich glaube 11:30 bouldern" to this calendar offer.
  const initial = await proposeCalendarAction(client, config, job, family, {
    action: "create", title: "Bouldern zu Milas Geburtstag", day: "2027-04-12", start: "11:30",
  });
  expect(initial.text).toContain("11:30 bis 12:30");
  const revised = await send("Bis 14:30 oder so");
  expect(revised?.text).toContain("„Bouldern zu Milas Geburtstag“ am 12.04.2027 von 11:30 bis 14:30 Uhr");
  const repeated = await send("Genau. Milas Geburtstag");
  expect(repeated?.text).toContain("11:30 bis 14:30");
  expect(repeated?.buttons?.map(b => b.title)).toEqual(["Eintragen", "Abbrechen"]);
  expect(operations).toEqual(["prepare", "followup", "revise", "followup", "revise"]);
  expect((await send("", initial.buttons![0].id, "sent-42"))?.text).toContain("nicht mehr gültig");
  expect((await send("", repeated!.buttons![0].id, "sent-44"))?.text).toContain("Familienkalender");
  expect((await send("", repeated!.buttons![0].id, "sent-44"))?.text).toContain("nicht mehr gültig");
  expect(operations.filter(op => op === "apply")).toHaveLength(1);
});

it.each([
  ["10.01", "10.01.2027 von 11:30 bis 12:30"],
  ["bis halb drei", "12.04.2027 von 11:30 bis 14:30"],
  ["bis ca. 14:30", "12.04.2027 von 11:30 bis 14:30"],
  ["doch erst um zwölf", "12.04.2027 von 12:00 bis 12:30"],
  ["Doch lieber ab 12", "12.04.2027 von 12:00 bis 12:30"],
  ["von 12 bis 14:30 Uhr", "12.04.2027 von 12:00 bis 14:30"],
  ["Einen Tag später", "13.04.2027 von 11:30 bis 12:30"],
])("revises only the requested fields for %s and checks conflicts again", async (text, expected) => {
  const events = [{ id: family, starts_on: "2027-04-12", ends_on: "2027-04-12", recurrence: "none",
    recurrence_until: null, recurrence_exceptions: [], all_day: false, starts_time: "13:00:00", ends_time: "14:00:00" }];
  const results: Record<string, string> = { prepare: "prepared", revise: "prepared" };
  const { client, getSavedCipher, rpc } = makeClient(events, results);
  const initial = await proposeCalendarAction(client, config, job, family, {
    action: "create", title: "Bouldern", day: "2027-04-12", start: "11:30", repeat: "weekly",
    responsibleMemberId: family, responsibleName: "Max",
  });
  expect(initial.text).not.toContain("schon ein Termin");
  results.followup = JSON.stringify({ source: job.event_key, cipher: getSavedCipher() });
  const next = { ...job, id: 43, event_key: "b".repeat(64) };
  const reply = await calendarAction(client, config, next, { command: "text", to: config.number, text, context: "sent" }, family);
  expect(reply?.text).toContain(expected + " Uhr, wöchentlich (zuständig: Max)");
  expect(reply?.text.includes("schon ein Termin")).toBe(expected.endsWith("14:30"));
  expect(reply?.refs?.calendarDraft).toBe(true);
  const args = rpc.mock.calls.at(-1)![1];
  expect(args).toMatchObject({ operation: "revise", source_key: job.event_key, reply_to: expect.any(String) });
  expect(open(config, "calendar:" + next.event_key, args.cipher!)).toMatchObject({
    repeat: "weekly", responsibleMemberId: family, title: "Bouldern",
  });
});

it("leaves other topics alone and cannot reuse a missing or consumed preview", async () => {
  const results: Record<string, string> = { prepare: "prepared" };
  const { client, rpc, getSavedCipher } = makeClient([], results);
  const msg = { command: "text" as const, to: config.number, text: "Bis 14:30" };
  for (const change of [{ forwarded: true }, { text: "Bis 14:30 muss ich einkaufen" }, { text: "Gibt es Aufgaben ohne Zuständigkeit?" }])
    expect(await calendarAction(client, config, job, { ...msg, ...change }, family)).toBeUndefined();
  expect(rpc).not.toHaveBeenCalled();
  expect(await calendarAction(client, config, job, msg, family)).toBeUndefined();
  await proposeCalendarAction(client, config, job, family, { action: "create", title: "Bouldern", day: "2027-04-12", start: "11:30" });
  results.followup = JSON.stringify({ source: job.event_key, cipher: getSavedCipher() });
  const next = { ...job, id: 43, event_key: "b".repeat(64) };
  for (const text of ["Bis 11:15", "Bis 24:80", "Bis halb 99"]) {
    const invalid = await calendarAction(client, config, next, { ...msg, text }, family);
    expect(invalid?.text).toContain("Welche Uhrzeiten");
    expect(invalid?.buttons).toBeUndefined();
  }
  expect(rpc.mock.calls.some(([, args]) => args.operation === "revise")).toBe(false);
  const stale = await calendarAction(client, config, next, msg, family);
  expect(stale?.text).toContain("nicht mehr gültig");
  expect(stale?.buttons).toBeUndefined();
});

it("retains the original event snapshot on a move and never retimes a deletion", async () => {
  const prior = { id: family, title: "Klettern", day: "2027-04-12", start: "09:00", end: "10:00" };
  const results: Record<string, string> = { prepare: "prepared", revise: "prepared", lookup: JSON.stringify([prior]) };
  const { client, getSavedCipher, rpc } = makeClient([], results);
  const next = { ...job, id: 43, event_key: "b".repeat(64) };
  const msg = { command: "text" as const, to: config.number, text: "Bis 14:30" };
  await proposeCalendarAction(client, config, job, family, {
    action: "move", title: prior.title, day: prior.day, newDay: "2027-04-13", start: "11:30",
  });
  results.followup = JSON.stringify({ source: job.event_key, cipher: getSavedCipher() });
  const reply = await calendarAction(client, config, next, msg, family);
  expect(reply?.text).toContain("vom 12.04.2027 (09:00–10:00 Uhr) auf den 13.04.2027 von 11:30 bis 14:30 Uhr verschieben");
  expect(open(config, "calendar:" + next.event_key, rpc.mock.calls.at(-1)![1].cipher!)).toMatchObject({
    action: "move", id: prior.id, oldDay: prior.day, oldStart: prior.start, oldEnd: prior.end, end: "14:30",
  });
  await proposeCalendarAction(client, config, job, family, { action: "delete", title: prior.title, day: prior.day });
  results.followup = JSON.stringify({ source: job.event_key, cipher: getSavedCipher() });
  expect(await calendarAction(client, config, next, msg, family)).toBeUndefined();
  expect(rpc.mock.calls.filter(([, args]) => args.operation === "revise")).toHaveLength(1);
});

it("recovers a committed revision on retry without applying a relative correction twice", async () => {
  const results: Record<string, string> = { prepare: "prepared", revise: "prepared" };
  const { client, getSavedCipher, rpc } = makeClient([], results);
  await proposeCalendarAction(client, config, job, family, {
    action: "create", title: "Bouldern", day: "2027-04-12", start: "11:30",
  });
  results.followup = JSON.stringify({ source: job.event_key, cipher: getSavedCipher() });
  const next = { ...job, id: 43, event_key: "b".repeat(64), attempts: 1 };
  const msg = { command: "text" as const, to: config.number, text: "Einen Tag später" };
  const first = await calendarAction(client, config, next, msg, family);
  expect(first?.text).toContain("13.04.2027");
  results.resume = rpc.mock.calls.at(-1)![1].cipher!;
  delete results.followup;
  const retry = { ...next, attempts: 2, lease: crypto.randomUUID() };
  expect(await calendarAction(client, config, retry, msg, family)).toEqual(first);
  expect(rpc.mock.calls.map(([, args]) => args.operation)).toEqual(["prepare", "followup", "revise", "resume"]);
  results.resume = "expired";
  expect((await calendarAction(client, config, retry, msg, family))?.buttons).toBeUndefined();
});

it.each([
  ["lieber Freitag", "2027-04-12", "2026-12-28T10:00:00Z", "2027-04-16"],
  ["lieber Montag", "2027-04-18", "2026-12-28T10:00:00Z", "2027-04-12"],
  ["Sonntag passt besser", "2027-04-12", "2026-12-28T10:00:00Z", "2027-04-18"],
  // Monday 28 December to Sunday 3 January is a single ISO week.
  ["lieber Freitag", "2026-12-28", "2026-12-28T10:00:00Z", "2027-01-01"],
  ["lieber Montag", "2027-01-03", "2026-12-21T10:00:00Z", "2026-12-28"],
  // Never in the past, today included.
  ["lieber Montag", "2026-12-18", "2026-12-16T12:00:00Z", "2026-12-21"],
  ["lieber Mittwoch", "2026-12-18", "2026-12-16T12:00:00Z", "2026-12-16"],
  ["lieber Mittwoch", "2026-12-18", "2026-12-16T23:30:00Z", "2026-12-23"],
  ["lieber morgen", "2027-04-12", "2026-12-28T10:00:00Z", "2026-12-29"],
])("resolves %s for a preview on %s received %s", (text, day, received, expected) => {
  expect(calendarFollowUp(text, received)?.({ title: "Test", day, start: "15:00", end: "16:00" })).toEqual({ day: expected });
});

it("leaves ambiguous weekday wording to the conversation", () => {
  for (const text of ["lieber nächsten Freitag", "doch diesen Freitag", "lieber kommenden Freitag"])
    expect(calendarFollowUp(text, "2026-12-28T10:00:00Z")).toBeUndefined();
});

async function pendingPreview(start: string, end: string, move = false) {
  const prior = { id: family, title: "Turnen", day: "2027-04-12", start: "09:00", end: "10:00" };
  const results: Record<string, string> = { prepare: "prepared", revise: "prepared", lookup: JSON.stringify([prior]) };
  const { client, getSavedCipher, rpc } = makeClient([], results);
  await proposeCalendarAction(client, config, job, family, {
    action: move ? "move" : "create", title: "Turnen", day: "2027-04-12", start, end, ...(move && { newDay: "2027-04-13" }),
  });
  results.followup = JSON.stringify({ source: job.event_key, cipher: getSavedCipher() });
  const next = { ...job, id: 43, event_key: "b".repeat(64) };
  const send = (text: string) => calendarAction(client, config, next, { command: "text", to: config.number, text }, family);
  const pending = (await pendingCalendar(client, config, next, { command: "text", to: config.number, text: "" }))!;
  return { client, next, pending, rpc, send };
}

it.each([
  ["doch um 17 Uhr", "17:00 bis 18:00"],
  ["um 14 Uhr", "14:00 bis 15:00"],
  ["doch halb vier", "15:30 bis 16:30"],
  ["erst um 15:30", "15:30 bis 16:00"],
  ["ab 14 Uhr", "14:00 bis 16:00"],
  ["doch erst um 17 Uhr", "17:00 bis 18:00"],
])("keeps the duration for %s unless only the beginning moves", async (text, expected) => {
  const { send } = await pendingPreview("15:00", "16:00");
  expect((await send(text))?.text).toContain("am 12.04.2027 von " + expected + " Uhr");
});

it("asks for the times when a shifted end would pass midnight", async () => {
  const { send, rpc } = await pendingPreview("15:00", "17:00");
  for (const text of ["um 22 Uhr", "um 23 Uhr"]) {
    const reply = await send(text);
    expect(reply?.text).toContain("Welche Uhrzeiten");
    expect(reply?.buttons).toBeUndefined();
  }
  expect(rpc.mock.calls.some(([, args]) => args.operation === "revise")).toBe(false);
});

it("applies the duration rule to model corrections and restricts a move to day and time", async () => {
  const empty = { title: null, day: null, start: null, end: null };
  const create = await pendingPreview("15:00", "16:30");
  const revise = ({ client, next, pending }: typeof create, patch: object) =>
    reviseCalendar(client, config, next, family, pending, { ...empty, ...patch });
  expect((await revise(create, { start: "17:00" })).text).toContain("von 17:00 bis 18:30 Uhr");
  expect((await revise(create, { start: "16:00", end: "16:30" })).text).toContain("von 16:00 bis 16:30 Uhr");
  expect((await revise(create, { repeat: "monthly" })).text).toContain("von 15:00 bis 16:30 Uhr, monatlich eintragen?");
  const move = await pendingPreview("15:00", "16:30", true);
  expect((await revise(move, { start: "17:00", repeat: "none" })).text).toContain("auf den 13.04.2027 von 17:00 bis 18:30 Uhr verschieben");
  for (const patch of [{ repeat: "weekly" }, { assignee: "Max" }]) {
    const reply = await revise(move, patch);
    expect(reply.text).toBe("Beim Verschieben kann ich nur Datum und Uhrzeit ändern.");
    expect(reply.buttons).toBeUndefined();
  }
});

it("confirms exactly the corrected rhythm and responsible person", async () => {
  const { client, next, pending, rpc } = await pendingPreview("15:00", "16:00");
  const reply = await reviseCalendar(client, config, next, family, pending, {
    repeat: "biweekly", assignee: "Max", responsible: { id: family, name: "Max" },
  });
  expect(reply.text).toContain("alle zwei Wochen (zuständig: Max) eintragen?");
  const cipher = rpc.mock.calls.at(-1)![1].cipher;
  rpc.mockImplementation(async (_, args) => ({ data: args.operation === "read" ? cipher : "created", error: null }));
  await calendarAction(client, config, { ...next, id: 44 }, { command: "button", to: config.number, text: "",
    button: reply.buttons![0].id, context: "sent" }, family);
  expect(rpc.mock.calls.at(-1)![1]).toMatchObject({ operation: "apply", command: { repeat: "biweekly", responsibleMemberId: family } });
});

it.each([
  ["14:30 Uhr - 16:30 Uhr", "16:30"],
  ["ab 14:30", "15:30"],
])("offers a day without a fake time, then adds %s to the same draft", async (text, end) => {
  const results: Record<string, string> = { prepare: "prepared", revise: "prepared" };
  const { client, getSavedCipher, rpc } = makeClient([], results);
  const initial = await calendarAction(client, config, job, {
    command: "text", to: config.number, text: "Termin Feier 10.01",
  }, family);
  expect(initial?.text).toContain("„Feier“ am 10.01.2027 ganztägig eintragen?");
  expect(initial?.text).not.toContain("Uhr");
  expect(initial?.buttons?.[0].title).toBe("Eintragen");
  expect(open(config, "calendar:" + job.event_key, getSavedCipher())).toMatchObject({ start: null, end: null });
  results.followup = JSON.stringify({ source: job.event_key, cipher: getSavedCipher() });
  const next = { ...job, id: 43, event_key: "b".repeat(64) };
  const reply = await calendarAction(client, config, next, { command: "text", to: config.number, text }, family);
  expect(reply?.text).toContain("„Feier“ am 10.01.2027 von 14:30 bis " + end + " Uhr");
  expect(reply?.buttons?.[0].id).not.toBe(initial?.buttons?.[0].id);
  expect(rpc.mock.calls.at(-1)?.[1]).toMatchObject({ operation: "revise", source_key: job.event_key });
});

it.each([
  ["morgen im Sportpark von 9 bis 11 Uhr", "Sportpark", "09:00", "11:00", "none"],
  ["morgen 9:15—11:30 bei Oma", "Oma", "09:15", "11:30", "none"],
  ["morgen, Uhrzeit ist noch unbekannt", undefined, null, null, "none"],
  ["morgen im Park, Zeit noch offen", "Park", null, null, "none"],
  ["morgen in der Feldstraße 12–14", "der Feldstraße 12–14", null, null, "none"],
  ["morgen um 9 Uhr wöchentlich", undefined, "09:00", "10:00", "weekly"],
])("prepares a single appointment with %s", async (suffix, location, start, end, repeat) => {
  const { client, getSavedCipher } = makeClient();
  const proposal = await calendarAction(client, config, job, {
    command: "text", to: config.number, text: "Termin Sport " + suffix,
  }, family);
  expect(proposal?.buttons).toHaveLength(2);
  const event = open(config, "calendar:" + job.event_key, getSavedCipher());
  expect(event).toMatchObject({ title: "Sport", day: "2026-12-17", start, end, repeat });
  if (location) expect(event).toHaveProperty("location", location);
  else expect(event).not.toHaveProperty("location");
});

it.each([
  "Termin Sport 10.01 oder 11.01",
  "Termin Sport morgen und Aufgabe Kuchen backen heute",
  "Termin Sport morgen bei Max 11:00–13:00 oder 15:00–17:00",
  "Lösche Termin Sport morgen im Park",
])("does not fold another date, action or constraint into %s", async text => {
  const { client, rpc } = makeClient();
  const result = await calendarAction(client, config, job, { command: "text", to: config.number, text }, family);
  expect(result?.buttons).toBeUndefined();
  expect(rpc).not.toHaveBeenCalled();
});

it("uses the complete weekday phrase or asks instead of dropping the modifier", async () => {
  const { client, getSavedCipher } = makeClient();
  const offer = (text: string) => calendarAction(client, config, job, { command: "text", to: config.number, text }, family);
  expect((await offer("Termin Sport übernächsten Montag"))?.buttons).toHaveLength(2);
  expect(open(config, "calendar:" + job.event_key, getSavedCipher()))
    .toMatchObject({ title: "Sport", day: "2026-12-28" });
  for (const phrase of ["letzten Montag", "diesen Mittwoch", "nächsten Freitag", "in zwei Wochen am Montag"])
    expect((await offer("Termin Sport " + phrase))?.buttons).toBeUndefined();
});
