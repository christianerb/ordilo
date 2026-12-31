// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { memoryKey } from "../memory";
import { digest, seal, type Config } from "../config";
import {
  readSchedule,
  saveSchedule,
  stopSchedule,
  isSessionWindowOpen,
  isTimeDue,
  isWithinQuietHours,
  localClock,
  openRecipient,
  scheduleOptOut,
  sealRecipient,
} from "../proactive-schedule";
import { runProactiveWhatsApp } from "../proactive";

const config: Config = {
  number: "491701234567",
  phoneId: "123",
  access: "a".repeat(20),
  key: randomBytes(32).toString("hex"),
  secret: "s".repeat(20),
  verify: "v".repeat(20),
  version: "v27.0",
};

const envKeys = [
  "ORDILO_AGENT_PROACTIVE_BINDING",
  "WHATSAPP_TEMPLATE_BRIEFING",
  "WHATSAPP_TEMPLATE_WEEKLY",
  "WHATSAPP_TEMPLATE_NUDGE",
  "WHATSAPP_TEMPLATE_LANGUAGE",
];

afterEach(() => {
  for (const key of envKeys) delete process.env[key];
});

describe("proactive WhatsApp commands and scheduling helpers", () => {
  it("only accepts explicit local revocations without the model", () => {
    expect(scheduleOptOut("Morgenbriefing aus")).toEqual({ kind: "morning", enabled: false });
    expect(scheduleOptOut("Wochenbriefing aus")).toEqual({ kind: "weekly", enabled: false });
    expect(scheduleOptOut("Hinweise aus")).toEqual({ kind: "nudges", enabled: false });
    for (const text of ["Morgenbriefing an", "Meine Briefings", "Morgenbriefing", "Wochenüberblick",
      "Wochenbriefing montags um 8 Uhr", "Hinweise an", "Sie sagte Morgenbriefing aus", "Morgenbriefing aus?"])
      expect(scheduleOptOut(text), text).toBeUndefined();
  });

  it("seals and verifies recipient phone number against subject_digest", () => {
    const binding = randomUUID();
    const to = "4917612345678";
    const expectedDigest = digest(config, "sender", to);
    const sealed = sealRecipient(config, binding, to);

    expect(openRecipient(config, binding, sealed, expectedDigest)).toBe(to);
    expect(openRecipient(config, binding, sealed, digest(config, "sender", "4917699999999"))).toBeNull();
    expect(openRecipient(config, randomUUID(), sealed, expectedDigest)).toBeNull();
  });

  it("computes local clock, overnight quiet hours, 24h window, and due windows", () => {
    // 2026-06-14 is a Sunday; Europe/Berlin is UTC+2 (CEST)
    const morning = new Date("2026-06-14T05:35:00Z"); // 07:35 Berlin
    const clock = localClock(morning, "Europe/Berlin");
    expect(clock.day).toBe("2026-06-14");
    expect(clock.weekday).toBe(0);
    expect(clock.hhmm).toBe("07:35");

    expect(isWithinQuietHours(new Date("2026-06-14T05:35:00Z"), "Europe/Berlin", "20:00", "08:00")).toBe(true);
    expect(isWithinQuietHours(new Date("2026-06-14T08:00:00Z"), "Europe/Berlin", "20:00", "08:00")).toBe(false);
    expect(isWithinQuietHours(new Date("2026-06-14T19:00:00Z"), "Europe/Berlin", "20:00", "08:00")).toBe(true);

    expect(isSessionWindowOpen("2026-06-14T00:00:00Z", new Date("2026-06-14T12:00:00Z"))).toBe(true);
    expect(isSessionWindowOpen("2026-06-13T00:00:00Z", new Date("2026-06-14T12:00:00Z"))).toBe(false);
    expect(isSessionWindowOpen(null, new Date("2026-06-14T12:00:00Z"))).toBe(false);

    expect(isTimeDue("07:30", "07:30")).toBe(true);
    expect(isTimeDue("07:45", "07:30")).toBe(true);
    expect(isTimeDue("07:59", "07:30")).toBe(false);
    expect(isTimeDue("07:29", "07:30")).toBe(false);
  });

  it("handles opt-in, status, and opt-out persistence cleanly", async () => {
    const binding = randomUUID();
    const to = "4917612345678";
    let stored: Record<string, unknown> | undefined;

    const client = {
      from: (table: string) => {
        expect(table).toBe("wa_proactive_schedules");
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: stored, error: null }),
            }),
          }),
          upsert: (row: Record<string, unknown>) => ({
            select: () => ({ maybeSingle: async () => {
              stored = row;
              return { data: { binding }, error: null };
            } }),
          }),
          update: (patch: Record<string, unknown>) => ({ eq: async () => {
            expect(Object.keys(patch).sort()).toEqual(["morning_enabled", "updated_at"]);
            stored = { ...stored, ...patch };
            return { error: null };
          } }),
        };
      },
    } as unknown as Parameters<typeof saveSchedule>[0];

    const disabled = await readSchedule(client, binding, "2026-06-13T06:00:00Z");
    expect(disabled.text).toContain("Morgenbriefing: aus");
    expect(disabled.text).toContain("wenn du es einschaltest, kommt es täglich, auch am Wochenende");
    expect(disabled.text).toContain("kein Briefing geplant");
    expect(stored).toBeUndefined();
    const cmd = { kind: "morning", enabled: true, time: "07:15" } as const;
    // Even an untyped caller cannot use an inferred command as a signed snapshot.
    await expect(saveSchedule(client, config, binding, to, "2026-06-14T06:00:00Z", cmd as Parameters<typeof saveSchedule>[5]))
      .rejects.toThrow("confirmed preview");
    expect(stored).toBeUndefined();
    const on = await saveSchedule(client, config, binding, to, "2026-06-14T06:00:00Z", { ...cmd, expected: null });
    expect(on.text).toContain("07:15 Uhr");
    expect(stored?.morning_enabled).toBe(true);
    expect(stored?.morning_time).toBe("07:15");

    const status = await readSchedule(client, binding, "2026-06-14T06:05:00Z");
    expect(status.personalLookup).toBe(true);
    expect(status.refs?.briefingTopic).toBe(true);
    expect(status.text).toContain("Morgenbriefing: an (07:15 Uhr)");
    expect(status.text).toContain("täglich, auch am Wochenende");
    expect(status.text).not.toContain("wenn du es einschaltest");
    expect(status.text).toContain("Wochenbriefing: aus");
    expect(status.text).toContain("\nAls Nächstes: Morgenbriefing am 15.06.2026 um 07:15 Uhr.\n");
    for (const [minute, active] of [[16,true],[43,true],[44,false]] as const) {
      const current = await readSchedule(client, binding, "2026-06-14T05:" + minute + ":00Z");
      expect(current.text.includes("\nKommt gleich: Morgenbriefing, geplant für 07:15 Uhr.\n")).toBe(active);
    }
    stored = {...stored,last_morning_day:"2026-06-14"};
    const sent = await readSchedule(client, binding, "2026-06-14T05:16:00Z");
    expect(sent.text).toContain("15.06.2026 um 07:15");
    stored = {...stored,weekly_enabled:true,weekly_day:0,weekly_time:"09:00"};
    const both = await readSchedule(client, binding, "2026-06-14T06:05:00Z");
    expect(both.text).toContain("Als Nächstes: Wochenbriefing am 14.06.2026 um 09:00 Uhr.");

    const off = await stopSchedule(client, binding, "morning");
    expect(off.text).toContain("aus");
    expect(off.personalLookup).toBe(true);
    expect(stored).toMatchObject({ morning_enabled: false, weekly_enabled: true });
  });
});

function createProactiveClient(rows: Record<string, unknown>[], options?: {
  pageError?: boolean;
  tasks?: Record<string, unknown>[];
  pushEnabled?: boolean;
  devices?: { id: string; timezone: string }[];
}) {
  const updates: Record<string, unknown>[] = [];
  const pushQueued: Record<string, unknown>[] = [];

  const ordered = rows.map(row => ({
    updated_at: "2026-06-14T20:00:00Z",
    local_day: row.weekly_enabled && row.weekly_day === 0 ? "2026-06-14" : "2026-06-15",
    morning_due: !!row.morning_enabled && !row.last_morning_day,
    weekly_due: !!row.weekly_enabled,
    nudge_due: !!row.nudges_enabled,
    ...row,
    binding: row.binding as string,
  })).sort((a, b) => a.binding.localeCompare(b.binding));
  const claims = new Set<string>();
  const client = {
    rpc: vi.fn(async (name: string, args: Record<string, string>) => {
      if (name === "wa_proactive_page") {
        if (args.p_after && options?.pageError) throw Error("Private error");
        const start = args.p_after ? ordered.findIndex(row => row.binding === args.p_after) + 1 : 0;
        return { data: ordered.slice(start, start + 25), error: null };
      }
      if (name === "wa_proactive_claim") {
        const key = [args.p_binding, args.p_kind, args.p_day].join(":");
        if (claims.has(key)) return { data: false, error: null };
        claims.add(key);
        updates.push({ [`last_${args.p_kind}_day`]: args.p_day });
        return { data: true, error: null };
      }
      if (name === "channel_tasks") return { data: { tasks: options?.tasks ?? [], nextOffset: null }, error: null };
      if (name === "wa_family") return { data: null, error: null };
      return { data: null, error: null };
    }),
    from: (table: string) => {
      if (table === "wa_proactive_schedules") {
        return {
          update: (patch: Record<string, unknown>) => ({
            eq: (_field: string, binding: string) => ({
              eq: async (column: string, day: string) => {
                const kind = column.split("_")[1];
                claims.delete([binding, kind, day].join(":"));
                updates.push(patch);
                return { error: null };
              },
            }),
          }),
        };
      }
      if (table === "calendar_events") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          lte: () => chain,
          gte: () => chain,
          order: () => chain,
          limit: async () => ({ data: [], error: null }),
        };
        return chain;
      }
      if (table === "notification_preferences") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: async () => ({
            data: options?.pushEnabled === false ? { enabled: false } : null,
            error: null,
          }),
        };
        return chain;
      }
      if (table === "push_devices") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          limit: async () => ({ data: options?.devices ?? [], error: null }),
        };
        return chain;
      }
      if (table === "push_deliveries") {
        return {
          upsert: async (row: Record<string, unknown>) => {
            pushQueued.push(row);
            return { error: null };
          },
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  } as unknown as Parameters<typeof runProactiveWhatsApp>[0];

  return { client, updates, pushQueued };
}

describe("runProactiveWhatsApp delivery & fallback", () => {
  function morningRow() {
    const binding = randomUUID();
    const to = "4917612345678";
    return {
      updated_at: "2026-06-14T20:00:00Z",
      binding,
      actor_id: randomUUID(),
      family_id: randomUUID(),
      subject_digest: digest(config, "sender", to),
      grants: ["tasks.read"],
      sealed_recipient: sealRecipient(config, binding, to),
      morning_enabled: true,
      morning_time: "07:30",
      weekly_enabled: false,
      weekly_day: 0,
      weekly_time: "18:00",
      nudges_enabled: false,
      quiet_start: "20:00",
      quiet_end: "08:00",
      timezone: "Europe/Berlin",
      last_inbound_at: "2026-06-14T20:00:00Z", // 9.5h ago -> open
      last_morning_day: null,
      last_weekly_day: null,
      last_nudge_day: null,
      personal_sealed: null,
      family_sealed: null,
    };
  }
  const clock = new Date("2026-06-15T05:35:00Z");
  it.each([["2026-06-14", false], ["2026-06-15", true], ["2026-06-16", false], ["2026-06-22", true]] as const)(
    "sends only an anonymous weekly check-in on %s", async (day, expected) => {
      const row = morningRow();
      const key = memoryKey(row.binding, { actor: row.actor_id, family: row.family_id, scopes: row.grants });
      const entry = { id: 1, title: "Kaution", opened: "2026-06-01", review: "2026-06-15" };
      const personal = seal(config, key, { version: 1, cases: { last: 1, entries: [entry] } });
      const { client } = createProactiveClient([{ ...row, personal_sealed: personal, local_day: day }]);
      const send = vi.fn<typeof import("../worker").deliverWhatsAppMessage>().mockResolvedValue({ ok: true, sentDigest: "sent" });
      await runProactiveWhatsApp(client, clock, config, send);
      expect(send).toHaveBeenCalledTimes(1);
      const text = send.mock.calls[0][2].text;
      expect(text.includes("Fällige Vorgänge")).toBe(expected);
      expect(text).not.toContain(entry.title);
    },
  );
  it.each([true,false])("checks yesterday only on opt-in and never guesses equipment from an activity (%s)", async initiative => {
    const row = morningRow();
    const key = memoryKey(row.binding,{actor:row.actor_id,family:row.family_id,scopes:row.grants});
    const personal_sealed = seal(config,key,{version:1,initiative,notes:["Dienstags um 14 Uhr Schwimmen"]});
    const tasks = [{id:randomUUID(),title:"Fest planen",status:"open",due_date:"2026-06-14"}];
    const {client} = createProactiveClient([{...row,personal_sealed}],{tasks});
    const send = vi.fn<typeof import("../worker").deliverWhatsAppMessage>().mockResolvedValue({ok:true,sentDigest:"sent"});
    await runProactiveWhatsApp(client,clock,config,send);
    expect(send).toHaveBeenCalledTimes(1);
    const text = send.mock.calls[0][2].text;
    expect(text).not.toContain("Schwimmbrille");
    expect(text.includes("Von gestern")).toBe(initiative);
  });

  it("still sends a weekly briefing after a simultaneous morning failure", async () => {
    const { client } = createProactiveClient([{ ...morningRow(), weekly_enabled: true, weekly_day: 1 }]);
    const send = vi.fn<typeof import("../worker").deliverWhatsAppMessage>()
      .mockRejectedValueOnce(Error("offline")).mockResolvedValue({ ok: true, sentDigest: "weekly" });
    expect(await runProactiveWhatsApp(client, clock, config, send)).toMatchObject({ failures: 1, weekly: 1, morning: 0 });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("uses the database day and due flags even if the worker clock differs", async () => {
    const { client, updates } = createProactiveClient([{ ...morningRow(), local_day: "2026-06-16", morning_time: "09:00" }]);
    const send = vi.fn(async () => ({ ok: true as const, sentDigest: "sent" }));
    expect(await runProactiveWhatsApp(client, clock, config, send)).toMatchObject({ morning: 1 });
    expect(updates).toEqual([{ last_morning_day: "2026-06-16" }]);
  });

  it("counts failed pages together with earlier failures without logging private data", async () => {
    const { client } = createProactiveClient(Array.from({ length: 25 }, morningRow), { pageError: true });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const send = vi.fn(async () => ({ ok: true as const, sentDigest: "sent" })).mockRejectedValueOnce(Error("private"));
    try {
      expect(await runProactiveWhatsApp(client, clock, config, send)).toMatchObject({ failures: 2, morning: 24 });
      expect(warn).toHaveBeenCalledExactlyOnceWith("whatsapp.proactive_failed", { failures: 2 });
    } finally { warn.mockRestore(); }
  });

  it("rejects malformed rows and repeated cursors before sending", async () => {
    const row = morningRow();
    const send = vi.fn(async () => ({ ok: true as const, sentDigest: "sent" }));
    for (const rows of [[{ ...row, updated_at: "invalid" }], [row, row]]) {
      const { client } = createProactiveClient(rows);
      expect(await runProactiveWhatsApp(client, clock, config, send)).toMatchObject({ failures: 1 });
    }
    expect(send).not.toHaveBeenCalled();
  });

  it("keeps five sends in flight and drains later pages behind one stalled recipient", async () => {
    const { client, updates } = createProactiveClient(Array.from({ length: 100 }, morningRow));
    let releaseSlow!: () => void, releaseRest!: () => void;
    const slow = new Promise<void>(resolve => { releaseSlow = resolve; });
    const rest = new Promise<void>(resolve => { releaseRest = resolve; });
    let started = 0, active = 0, peak = 0;
    const send = async () => {
      peak = Math.max(peak, ++active);
      await (++started === 1 ? slow : rest);
      active--;
      return { ok: true as const, sentDigest: "sent" };
    };
    const run = runProactiveWhatsApp(client, clock, config, send);
    try {
      await vi.waitFor(() => expect(started).toBe(5));
      releaseRest();
      await vi.waitFor(() => expect(started).toBe(100));
      expect(active).toBe(1);
      expect(peak).toBe(5);
    } finally {
      releaseRest();
      releaseSlow();
      await run;
    }
    expect(await run).toMatchObject({ morning: 100, skipped: 0 });
    expect(updates).toHaveLength(100);
    const pages = vi.mocked(client.rpc).mock.calls.filter(([name]) => name === "wa_proactive_page");
    expect(pages).toHaveLength(5); // Four full pages and one empty page.
  });

  it("reserves each item once across concurrent workers and multiple pages", async () => {
    const { client } = createProactiveClient(Array.from({ length: 27 }, morningRow));
    const send = vi.fn(async () => ({ ok: true as const, sentDigest: "sent" }));
    await Promise.all([runProactiveWhatsApp(client, clock, config, send), runProactiveWhatsApp(client, clock, config, send)]);
    expect(send).toHaveBeenCalledTimes(27);
  });

  it("releases a definite rejection for a retry and lets other families proceed", async () => {
    const { client } = createProactiveClient([morningRow(), morningRow()]);
    const send = vi.fn<typeof import("../worker").deliverWhatsAppMessage>()
      .mockResolvedValueOnce({ ok: false, outsideWindow: false })
      .mockResolvedValue({ ok: true, sentDigest: "sent" });
    expect(await runProactiveWhatsApp(client, clock, config, send)).toMatchObject({ failures: 1, morning: 1 });
    expect(await runProactiveWhatsApp(client, clock, config, send)).toMatchObject({ morning: 1 });
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("only sends the open-task hint from 15:00 outside quiet hours", async () => {
    const row = { ...morningRow(), morning_enabled: false, nudges_enabled: true };
    const tasks = [{ id: randomUUID(), title: "Privat", due_date: "2026-06-15", status: "open" }];
    const { client } = createProactiveClient([row], { tasks });
    const send = vi.fn<typeof import("../worker").deliverWhatsAppMessage>().mockResolvedValue({ ok: true, sentDigest: "sent" });
    for (const hour of [12, 13, 14]) {
      await runProactiveWhatsApp(client, new Date(Date.UTC(2026, 5, 15, hour)), config, send);
      expect(send).toHaveBeenCalledTimes(hour < 13 ? 0 : 1);
    }
    expect(send.mock.calls[0][2].text).not.toContain("Privat");
  });

  it("does not replay or push after an ambiguous provider response", async () => {
    const { client, pushQueued } = createProactiveClient([morningRow()], {
      devices: [{ id: randomUUID(), timezone: "Europe/Berlin" }],
    });
    const send = vi.fn(async () => ({ ok: false as const, outsideWindow: false, uncertain: true }));
    expect(await runProactiveWhatsApp(client, clock, config, send)).toMatchObject({ failures: 1 });
    await runProactiveWhatsApp(client, clock, config, send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(pushQueued).toHaveLength(0);
  });

  it("sends free-form WhatsApp text when 24h window is open and marks dedupe day", async () => {
    const now = clock;
    const { client, updates } = createProactiveClient([morningRow()]);

    const sender = vi.fn<typeof import("../worker").deliverWhatsAppMessage>(async () => ({
      ok: true as const,
      sentDigest: "sent1",
    }));
    const summary = await runProactiveWhatsApp(client, now, config, sender);

    expect(summary).toEqual({ morning: 1, weekly: 0, nudges: 0, templates: 0, pushFallback: 0, skipped: 0 });
    expect(sender).toHaveBeenCalledTimes(1);
    expect(sender.mock.calls[0]?.[2].template).toBeUndefined();
    expect(updates).toEqual([expect.objectContaining({ last_morning_day: "2026-06-15" })]);
  });

  it("falls back to Meta utility template when 24h session window returns 131047", async () => {
    process.env.WHATSAPP_TEMPLATE_BRIEFING = "ordilo_morning_briefing";
    const binding = randomUUID();
    const to = "4917612345678";
    const now = new Date("2026-06-15T05:35:00Z"); // 07:35 Berlin
    const { client, updates } = createProactiveClient([{
      binding,
      actor_id: randomUUID(),
      family_id: randomUUID(),
      subject_digest: digest(config, "sender", to),
      grants: ["tasks.read"],
      sealed_recipient: sealRecipient(config, binding, to),
      morning_enabled: true,
      morning_time: "07:30",
      weekly_enabled: false,
      weekly_day: 0,
      weekly_time: "18:00",
      nudges_enabled: false,
      quiet_start: "20:00",
      quiet_end: "08:00",
      timezone: "Europe/Berlin",
      last_inbound_at: "2026-06-14T20:00:00Z", // appears open locally, rejected by Meta with 131047
      last_morning_day: null,
      last_weekly_day: null,
      last_nudge_day: null,
      personal_sealed: null,
      family_sealed: null,
    }]);

    const sender = vi.fn<typeof import("../worker").deliverWhatsAppMessage>()
      .mockResolvedValueOnce({ ok: false as const, outsideWindow: true })
      .mockResolvedValueOnce({ ok: true as const, sentDigest: "tpl1" });

    const summary = await runProactiveWhatsApp(client, now, config, sender);

    expect(summary).toEqual({ morning: 1, weekly: 0, nudges: 0, templates: 1, pushFallback: 0, skipped: 0 });
    expect(sender).toHaveBeenCalledTimes(2);
    expect(sender.mock.calls[1]?.[2].template?.name).toBe("ordilo_morning_briefing");
    expect(updates).toEqual([expect.objectContaining({ last_morning_day: "2026-06-15" })]);
  });

  it("falls back to iOS push_deliveries when 24h window is closed and no template is configured", async () => {
    const binding = randomUUID();
    const deviceId = randomUUID();
    const familyId = randomUUID();
    const to = "4917612345678";
    const now = new Date("2026-06-14T16:05:00Z"); // Sunday 18:05 Berlin
    const { client, pushQueued, updates } = createProactiveClient([{
      binding,
      actor_id: randomUUID(),
      family_id: familyId,
      subject_digest: digest(config, "sender", to),
      grants: ["tasks.read"],
      sealed_recipient: sealRecipient(config, binding, to),
      morning_enabled: false,
      morning_time: "07:30",
      weekly_enabled: true,
      weekly_day: 0,
      weekly_time: "18:00",
      nudges_enabled: false,
      quiet_start: "20:00",
      quiet_end: "08:00",
      timezone: "Europe/Berlin",
      last_inbound_at: "2026-06-10T10:00:00Z", // > 24h old
      last_morning_day: null,
      last_weekly_day: null,
      last_nudge_day: null,
      personal_sealed: null,
      family_sealed: null,
    }], {
      devices: [{ id: deviceId, timezone: "Europe/Berlin" }],
    });

    const sender = vi.fn(async () => ({ ok: true as const, sentDigest: "unused" }));
    const summary = await runProactiveWhatsApp(client, now, config, sender);

    expect(summary).toEqual({ morning: 0, weekly: 1, nudges: 0, templates: 0, pushFallback: 1, skipped: 0 });
    expect(sender).not.toHaveBeenCalled();
    expect(pushQueued).toHaveLength(1);
    expect(pushQueued[0]).toMatchObject({
      device_id: deviceId,
      kind: "daily",
      event_key: `proactive:weekly:${binding}:2026-06-14`,
    });
    expect(updates).toEqual([expect.objectContaining({ last_weekly_day: "2026-06-14" })]);
  });

  it("sends a daily clash nudge during daytime hours when tasks collide", async () => {
    const binding = randomUUID();
    const to = "4917612345678";
    const now = new Date("2026-06-15T08:30:00Z"); // Monday 10:30 Berlin
    const { client, updates } = createProactiveClient([{
      binding,
      actor_id: randomUUID(),
      family_id: randomUUID(),
      subject_digest: digest(config, "sender", to),
      grants: ["tasks.read"],
      sealed_recipient: sealRecipient(config, binding, to),
      morning_enabled: false,
      morning_time: "07:30",
      weekly_enabled: false,
      weekly_day: 0,
      weekly_time: "18:00",
      nudges_enabled: true,
      quiet_start: "20:00",
      quiet_end: "08:00",
      timezone: "Europe/Berlin",
      last_inbound_at: "2026-06-15T07:00:00Z",
      last_morning_day: null,
      last_weekly_day: null,
      last_nudge_day: null,
      personal_sealed: null,
      family_sealed: null,
    }], {
      tasks: [
        { id: randomUUID(), title: "Zahnarzt 15:00", due_date: "2026-06-15", status: "open" },
        { id: randomUUID(), title: "Fußball 15:00", due_date: "2026-06-15", status: "open" },
      ],
    });

    const sender = vi.fn<typeof import("../worker").deliverWhatsAppMessage>(async () => ({
      ok: true as const,
      sentDigest: "nudge1",
    }));
    const summary = await runProactiveWhatsApp(client, now, config, sender);

    expect(summary).toEqual({ morning: 0, weekly: 0, nudges: 1, templates: 0, pushFallback: 0, skipped: 0 });
    expect(sender.mock.calls[0]?.[2].text).toContain("15:00 Uhr");
    expect(updates).toEqual([expect.objectContaining({ last_nudge_day: "2026-06-15" })]);
  });

  it("skips already-sent days and honors ORDILO_AGENT_PROACTIVE_BINDING=0 kill-switch", async () => {
    const binding = randomUUID();
    const to = "4917612345678";
    const now = new Date("2026-06-15T05:35:00Z"); // Monday 07:35 Berlin
    const row = {
      binding,
      actor_id: randomUUID(),
      family_id: randomUUID(),
      subject_digest: digest(config, "sender", to),
      grants: ["tasks.read"],
      sealed_recipient: sealRecipient(config, binding, to),
      morning_enabled: true,
      morning_time: "07:30",
      weekly_enabled: false,
      weekly_day: 0,
      weekly_time: "18:00",
      nudges_enabled: false,
      quiet_start: "20:00",
      quiet_end: "08:00",
      timezone: "Europe/Berlin",
      last_inbound_at: "2026-06-14T20:00:00Z",
      last_morning_day: "2026-06-15", // already sent today
      last_weekly_day: null,
      last_nudge_day: null,
      personal_sealed: null,
      family_sealed: null,
    };

    const { client } = createProactiveClient([row]);
    const sender = vi.fn(async () => ({ ok: true as const, sentDigest: "sent" }));
    const deduped = await runProactiveWhatsApp(client, now, config, sender);
    expect(deduped.morning).toBe(0);
    expect(deduped.skipped).toBe(1);
    expect(sender).not.toHaveBeenCalled();

    process.env.ORDILO_AGENT_PROACTIVE_BINDING = "0";
    const { client: client2 } = createProactiveClient([{ ...row, last_morning_day: null }]);
    const killed = await runProactiveWhatsApp(client2, now, config, sender);
    expect(killed.morning).toBe(0);
    expect(killed.skipped).toBe(1);
    expect(sender).not.toHaveBeenCalled();
  });
});

it("offers one renewal on day 80 in an opted-in morning briefing only",async()=>{
  const {routineCheckIn}=await import("../proactive");
  const actor=randomUUID(),member=randomUUID();
  const graph={actor,members:[{id:member,name:"Mara",linked_user_id:actor,birthdate:null}],edges:[]};
  const now=new Date("2026-04-04T06:00:00Z");
  const memory={version:1 as const,initiative:true,notes:[],details:[{member,relationship:"self" as const,kind:"routine" as const,
    observed:new Date(+now-80*86400000).toISOString(),value:"freitags Fechten"}]};
  const check=(state:typeof memory & {learningOff?:boolean},day="2026-04-04")=>routineCheckIn(state,graph,now,day,"Europe/Berlin");
  expect(check(memory)).toContain("Bestätige Routine für Mara: freitags Fechten");
  const sameDay=check({...memory,details:[...memory.details,{...memory.details[0],value:"montags Turnen"}]});
  expect(sameDay).toContain("freitags Fechten");
  expect(sameDay).toContain("montags Turnen");
  expect(check(memory,"2026-04-05")).toBe("");
  expect(check({...memory,initiative:false})).toBe("");
  expect(check({...memory,learningOff:true})).toBe("");
});
