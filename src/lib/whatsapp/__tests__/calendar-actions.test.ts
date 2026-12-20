import { expect, it, vi } from "vitest";
import { calendarAction, parseGermanCalendarDate, proposeCalendarAction } from "../calendar-actions";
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
  expect(invalid.text).toContain("Wie soll der Termin aussehen?");
});
