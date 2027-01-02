// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { open } from "../config";
import { fileDialog } from "../documents";
import { readUpload } from "../recent-upload";
import { uploadCalendar } from "../upload-calendar";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));
vi.mock("@/lib/analytics/api-usage", () => ({ withUsageScope: (_: unknown, run: () => unknown) => run() }));

const config = { number: "49123456789", phoneId: "123", access: "", key: "07".repeat(32), secret: "", verify: "", version: "v27.0" };
const binding = randomUUID(), doc = randomUUID(), source = "b".repeat(64);
const auth = { actor: randomUUID(), family: randomUUID(), scopes: ["tasks.read", "tasks.propose"] };
const job = { id: 9, lease: randomUUID(), binding, subject: "s".repeat(64), event_key: "a".repeat(64), received_at: "2027-01-02T08:00:00Z" };
const report = { command: "other" as const, to: config.number, text: "", afterFile: doc, arrival: source };

const page = ["Einladung zu meinem 7. Geburtstag!", "Samstag, 2. Januar 2027, 11:30 Uhr", "Kletterhalle Waldtal", "Waldstr. 17",
  "Abholen 13:45", "Bitte sportliche Kleidung anziehen.", "Deine Winnie"];
const invitation = { status: "analyzed", mime_type: "image/jpeg", document_type: "letter", ocr_text: page.join("\n"),
  corrections_text: null as string | null, title: "Einladung zum 7. Geburtstag von Winnie", summary: "Winnie lädt zum Klettern ein." as string | null };
const event = { language: "de", heading: 0, date: 1, time: 1, venue: page[2], address: page[3],
  additional: { label: "Abholen", clock: "13:45", marksEnd: true }, note: page[5] };
const read = (reading: object) => create.mockResolvedValue({ status: "completed",
  output_text: JSON.stringify({ lines: [], event: null, missing: null, ...reading }) });

type Tables = { documents?: object; tasks?: object[]; calendar_events?: object[] };
function setup(tables: Tables = {}) {
  let sealed = "";
  const rpc = vi.fn(async (name: string, args: { operation?: string; cipher?: string }) => {
    if (name === "wa_calendar") sealed = args.cipher ?? "";
    return { data: name === "wa_calendar" ? "prepared" : true, error: null };
  });
  const from = vi.fn((table: string) => {
    const row = table === "documents" ? { ...invitation, ...tables.documents } : null;
    const result = { data: table === "documents" ? row : table === "wa_jobs" ? null : tables[table as keyof Tables] ?? [], error: null };
    const query: Record<string, unknown> = { then: (done: (value: unknown) => unknown) => Promise.resolve(result).then(done) };
    for (const step of ["select", "eq", "is", "not", "lt", "lte", "or", "order", "limit", "abortSignal", "maybeSingle", "throwOnError"])
      query[step] = () => query;
    return query;
  });
  const client = { rpc, from } as unknown as Parameters<typeof fileDialog>[0];
  return { client, rpc, run: () => fileDialog(client, config, job, auth, report),
    card: () => open(config, "calendar:" + job.event_key, sealed) as Record<string, unknown> };
}

beforeEach(() => {
  create.mockReset();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-02T08:01:00Z") });
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", config.number);
  for (const name of ["WHATSAPP_BINDINGS", "CALENDAR_BINDING", "CALENDAR_WRITE_BINDING"]) vi.stubEnv("ORDILO_AGENT_" + name, binding);
  read({ lines: [0, 1, 2], event });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

it("reports an invitation by itself and asks for the one decision left", async () => {
  const { run, card } = setup();
  const reply = await run();
  for (const part of ["Danke für das Foto!", "abgelegt", "Einladung zum 7. Geburtstag von Winnie", "Heute, Samstag, 2. Januar 2027 · 11:30",
    "Kletterhalle Waldtal, Waldstr. 17", "Abholen · 13:45", "sportliche Kleidung", "Soll ich den Termin in euren Familienkalender eintragen?"])
    expect(reply?.text).toContain(part);
  expect(reply?.text).not.toMatch(/schreib|„/iu);
  expect(reply?.buttons?.map(button => button.title)).toEqual(["Eintragen", "Nein, danke"]);
  expect(card()).toMatchObject({ action: "create", title: "Einladung zum 7. Geburtstag von Winnie", day: "2027-01-02",
    start: "11:30", end: "13:45", file: { doc, source } });
  // Nobody asked, so no memory revision may hold the report back. The card
  // has to outlast the time between sending a photo and reading the reply.
  expect(reply).toMatchObject({ deferred: true, statusFile: doc, fileRef: doc, calendarWrite: true });
  expect(reply?.conversational).toBeUndefined();
  expect(Date.parse(reply!.expires!) - Date.parse(job.received_at)).toBeGreaterThan(23 * 3600000);
});

it.each([
  ["already saved", { calendar_events: [{ title: page[0], document_id: null }] }, "2027-01-02T08:01:00Z", "steht schon in eurem Familienkalender"],
  ["already over", {}, "2027-01-02T13:00:00Z", "schon vorbei"],
])("states that an event is %s instead of asking", async (_, tables, now, expected) => {
  vi.setSystemTime(new Date(now));
  const reply = await setup(tables).run();
  expect(reply?.text).toContain(expected);
  expect(reply?.text).toContain("abgelegt");
  expect(reply?.buttons).toBeUndefined();
});

it("names a clash before asking", async () => {
  const clash = { id: randomUUID(), title: "Schwimmen", starts_on: "2027-01-02", ends_on: "2027-01-02", recurrence: "none",
    recurrence_until: null, recurrence_exceptions: [], all_day: false, starts_time: "12:00:00", ends_time: "13:00:00", document_id: null };
  const reply = await setup({ calendar_events: [clash] }).run();
  expect(reply?.text).toContain("„Schwimmen“ (12:00–13:00 Uhr)");
  expect(reply?.buttons).toHaveLength(2);
});

it("describes a letter without an event and lists what may be left to do", async () => {
  read({ lines: [0] });
  const reply = await setup({
    documents: { ocr_text: "Klassenfahrt nach Lübeck", title: "Klassenfahrt", summary: "Die Klasse fährt im Mai nach Lübeck." },
    tasks: [{ title: "45 Euro bezahlen", due_date: "2027-01-15" }],
  }).run();
  expect(reply?.text).toContain("Die Klasse fährt im Mai nach Lübeck.");
  expect(reply?.text).toContain("• 45 Euro bezahlen · 15.01.2027");
  expect(reply?.text).toContain("https://ordilo.de/dokumente?doc=" + doc);
  expect(reply?.buttons).toBeUndefined();
});

it.each([["day", "Datum"], ["time", "Uhrzeit"]])("asks for a missing %s", async (missing, word) => {
  read({ lines: [0], missing });
  const reply = await setup().run();
  expect(reply?.text).toContain("fehlt mir ein");
  expect(reply?.text).toContain(word);
  expect(reply?.buttons).toBeUndefined();
});

it("summarizes without an offer when calendar changes are not allowed", async () => {
  vi.stubEnv("ORDILO_AGENT_CALENDAR_WRITE_BINDING", "0");
  const { run, rpc } = setup();
  const reply = await run();
  expect(reply?.text).toContain("Kletterhalle Waldtal");
  expect(reply?.text).not.toContain("Soll ich");
  expect(reply?.buttons).toBeUndefined();
  expect(rpc).not.toHaveBeenCalledWith("wa_calendar", expect.anything());
});

it.each([{ document_type: "credentials" }, { corrections_text: "edited" }])("withholds the contents of %o", async documents => {
  const reply = await setup({ documents }).run();
  expect(reply?.text).toContain("abgelegt");
  expect(reply?.text).not.toContain("Winnie");
  expect(reply?.fileRef).toBeUndefined();
  expect(create).not.toHaveBeenCalled();
});

it("reports a failed reading and a model outage truthfully", async () => {
  expect((await setup({ documents: { status: "failed" } }).run())?.text).toContain("nicht einlesen");
  expect(create).not.toHaveBeenCalled();
  create.mockRejectedValue(Error("Unavailable"));
  const reply = await setup().run();
  expect(reply?.text).toContain("abgelegt");
  expect(reply?.buttons).toBeUndefined();
});

it("keeps the card within WhatsApp's limit", async () => {
  const lines = ["Einladung " + "a".repeat(140), page[1], "Halle " + "b".repeat(90), "Weg " + "c".repeat(90), page[4], "Bitte " + "d".repeat(190)];
  read({ lines: [0], event: { ...event, venue: lines[2], address: lines[3], note: lines[5] } });
  const title = "Termin " + "t".repeat(112);
  const clash = { id: randomUUID(), title, starts_on: "2027-01-02", ends_on: "2027-01-02", recurrence: "none",
    recurrence_until: null, recurrence_exceptions: [], all_day: false, starts_time: "12:00:00", ends_time: "13:00:00", document_id: null };
  const reply = await setup({ documents: { ocr_text: lines.join("\n") }, calendar_events: [clash] }).run();
  expect(reply?.buttons).toHaveLength(2);
  expect(reply!.text.length).toBeLessThanOrEqual(1024);
});

it("keeps the newest card text when a long event is summarized again", async () => {
  const lines = ["Einladung " + "a".repeat(145), page[1], "Halle " + "b".repeat(90), "Weg " + "c".repeat(90), page[4], "Bitte " + "d".repeat(190)];
  read({ lines: [0], event: { ...event, venue: lines[2], address: lines[3], note: lines[5] } });
  const open = "Soll ich den geänderten Termin eintragen? " + "x".repeat(700);
  const reply = await readUpload(setup({ documents: { ocr_text: lines.join("\n") } }).client, auth, { job: job.id, claim: job.lease },
    doc, "", "de", { summary: true, offer: async () => ({ private: true, text: open, buttons: [{ id: "cal:apply", title: "Eintragen" }] }) });
  expect(reply).toMatchObject({ buttons: [{ title: "Eintragen" }], text: expect.stringContaining(open) });
  expect((reply as { text: string }).text.length).toBeLessThanOrEqual(1024);
});

it("only trusts an archive title whose names and numbers are printed in the file", async () => {
  for (const title of ["Einladung zum 7. Geburtstag von Mika", "Einladung zum 8. Geburtstag von Winnie", "Einladung"]) {
    const { run, card } = setup({ documents: { title } });
    await run();
    expect(card().title).toBe(page[0]);
  }
});

const planned = { title: page[0], day: "2027-01-02", start: "11:30", end: "13:45", location: page[2], additional: undefined, note: undefined };
const redisplay = vi.fn(async () => ({ text: "Offener Vorschlag", buttons: [{ id: "cal:apply", title: "Eintragen" }] }));
const calendar = (client: Parameters<typeof uploadCalendar>[0], intent: "calendarStatus" | "calendarPreview", options = {}) =>
  uploadCalendar(client, config, job, auth, config.number, { doc, source }, intent, "de", options)(planned);

it("answers whether it is saved and offers the missing step right away", async () => {
  const reply = await calendar(setup().client, "calendarStatus");
  expect(reply.text).toMatch(/^Nein, der Termin steht noch nicht im Familienkalender\./u);
  expect(reply.buttons).toHaveLength(2);
  const { client, rpc } = setup();
  expect((await calendar(client, "calendarStatus", { once: true })).buttons).toBeUndefined();
  vi.setSystemTime(new Date("2027-01-02T13:00:00Z"));
  expect((await calendar(client, "calendarStatus")).text).toContain("schon vorbei");
  expect(rpc).not.toHaveBeenCalledWith("wa_calendar", expect.anything());
});

it("shows an open card again instead of a second one", async () => {
  const { client, rpc } = setup();
  const again = await calendar(client, "calendarPreview", { redisplay });
  expect(again).toMatchObject({ buttons: [{ title: "Eintragen" }], text: expect.stringContaining("Tippe auf den Button") });
  const status = await calendar(client, "calendarStatus", { redisplay });
  expect(status.text).toContain("wartet noch");
  expect(status.buttons).toBeUndefined();
  expect(redisplay).toHaveBeenCalledTimes(1);
  expect(rpc).not.toHaveBeenCalledWith("wa_calendar", expect.anything());
});
