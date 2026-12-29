// @vitest-environment node
import { randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ create: vi.fn(), reserve: vi.fn(), release: vi.fn(), consent: vi.fn() }));
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create: mocks.create } }) }));
vi.mock("@/lib/ai/consent", () => ({ hasAiDataSharingConsent: mocks.consent }));
vi.mock("@/lib/billing/quota", () => ({ billingEntitlementsEnabled: () => true,
  reserveMonthlyUsage: mocks.reserve, releaseMonthlyUsage: mocks.release }));
vi.mock("@/lib/agent/capabilities", async original => ({ ...await original<object>(),
  conversationalPilot: () => true, whatsappPilot: () => true, profilesAllowed: () => true }));
vi.mock("../permissions", async original => ({ ...await original<object>(),
  calendarWrites: (_: string, __: string, scopes: string[]) => scopes.includes("calendar.propose") }));
import { fileDialog } from "../documents";
import type { Config } from "../config";

const config: Config = { access: "", secret: "", phoneId: "123", number: "491700000000", verify: "", version: "v23.0", key: "07".repeat(32) };
const document = randomUUID();
const job = { id: 1, lease: randomUUID(), binding: randomUUID(), subject: "c".repeat(64), event_key: "a".repeat(64), received_at: "2026-12-16T12:00:00Z" };
const auth = { actor: randomUUID(), family: randomUUID(), scopes: ["tasks.read", "tasks.propose", "calendar.propose"] };
const invitation = "Der Elternabend findet am 12.01.2027 um 19:30 Uhr statt.";
let letter: string, stored: { document: string; source: string } | null, reserved: boolean, saved: string | null;

const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
  if (name === "wa_file_context") return { data: stored };
  if (name === "wa_reserve") { const data = reserved ? null : {}; reserved = true; return { data }; }
  // The real functions refuse a job without its reservation.
  if (name === "wa_prepare") return { data: reserved ? { action: "tasks.create", expires: "2026-12-16T12:15:00Z",
    title: null, due: null, values: { title: "Formular abgeben" }, ...(args.command as object) } : null };
  if (args.operation === "prepare") { saved = args.cipher as string; return { data: "prepared" }; }
  if (args.operation === "resume") return { data: saved };
  return { data: true };
});
const table = (rows: unknown) => {
  const query: Record<string, unknown> = {};
  for (const name of ["select", "eq", "order", "limit", "lte", "or", "in"]) query[name] = () => query;
  query.maybeSingle = async () => ({ data: { status: "confirmed", document_type: "letter", ocr_text: letter, corrections_text: null } });
  query.abortSignal = async () => ({ data: rows, error: null });
  return query;
};
const client = { rpc, from: () => table([]) } as unknown as Parameters<typeof fileDialog>[0];
const ask = (text: string, patch = {}, access = auth) =>
  fileDialog(client, config, job, access, { command: "text", to: "49123", text, context: "receipt", ...patch });
const answers = (value: unknown) => mocks.create.mockResolvedValue({ status: "completed", output_text: JSON.stringify(value) });
const evening = { status: "valid", statusQuote: null, dates: [{ day: "2027-01-12", dayQuote: "am 12.01.2027",
  clock: "clear", start: "19:30", end: null, timeQuote: "um 19:30 Uhr" }] };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.create.mockReset();
  mocks.consent.mockResolvedValue(true);
  mocks.reserve.mockResolvedValue({ allowed: true });
  letter = invitation; stored = { document, source: "b".repeat(64) }; reserved = false; saved = null;
});

it.each(["Termin aus dem Brief: Elternabend", "Kannst du den Termin aus dem Brief eintragen?", "Mach daraus einen Termin"])(
  "previews the printed appointment with its quote and saves nothing yet: %s", async text => {
    letter += "\nAn diesem Tag entfällt der Sportunterricht.";
    answers(evening);
    const result = await ask(text);
    expect(result?.text).toContain("Im Dokument steht: „am 12.01.2027 … um 19:30 Uhr“");
    expect(result?.text).toContain("Prüfe auch diese Stelle: „An diesem Tag entfällt der Sportunterricht.“");
    expect(result?.text).toMatch(/12\.01\.2027 von 19:30/u);
    expect(result?.text.length).toBeLessThan(1024);
    expect(result?.buttons).toHaveLength(2);
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls.some(([, args]) => args.operation === "apply")).toBe(false);
  });

it("prepares a task with one reservation for the whole job", async () => {
  letter = "Bitte das Formular bis zum 11.01.2027 abgeben.";
  answers({ status: "valid", statusQuote: null, dates: [{ day: "2027-01-11", dayQuote: "bis zum 11.01.2027", clock: "none", start: null, end: null, timeQuote: null }] });
  const result = await ask("Aufgabe aus dem Brief: Formular abgeben");
  expect(rpc).toHaveBeenCalledWith("wa_prepare", expect.objectContaining({
    command: { action: "tasks.create", values: { title: "Formular abgeben", due_date: "2027-01-11" } } }));
  expect(result?.buttons).toHaveLength(2);
  expect(result?.text).toContain("„bis zum 11.01.2027“");
  expect(rpc.mock.calls.filter(([name]) => name === "wa_reserve")).toHaveLength(1);
});

it("shows a stored task proposal again after a retry without reading the letter twice", async () => {
  reserved = true;
  const result = await fileDialog(client, config, { ...job, proposal_id: randomUUID() }, auth,
    { command: "text", to: "49123", text: "Aufgabe aus dem Brief: Formular abgeben", context: "receipt" });
  expect(rpc).toHaveBeenCalledWith("wa_prepare", expect.objectContaining({ command: {} }));
  expect(mocks.create).not.toHaveBeenCalled();
  expect(result?.buttons).toHaveLength(2);
});

it("shows a stored appointment again after a retry without reading the letter twice", async () => {
  answers(evening);
  const first = await ask("Termin aus dem Brief: Elternabend");
  const again = () => fileDialog(client, config, { ...job, attempts: 2 }, auth,
    { command: "text", to: "49123", text: "Termin aus dem Brief: Elternabend", context: "receipt" });
  const result = await again();
  expect(result?.text).toMatch(/12\.01\.2027 von 19:30/u);
  expect(result?.buttons).toEqual(first?.buttons);
  expect(mocks.create).toHaveBeenCalledTimes(1);
  expect(rpc.mock.calls.filter(([name]) => name === "wa_reserve")).toHaveLength(1);
  saved = "expired";
  expect((await again())?.buttons).toBeUndefined();
});

it("quotes a cancellation in free wording instead of proposing the appointment", async () => {
  letter += "\nDer Elternabend muss leider ausfallen.";
  answers({ status: "cancelled", statusQuote: "Der Elternabend muss leider ausfallen.", dates: [] });
  const result = await ask("Termin aus dem Brief");
  expect(result?.text).toBe("Im Dokument steht eine Absage.\nIm Dokument steht: „Der Elternabend muss leider ausfallen.“\nIch habe nichts eingetragen.");
  expect(result?.buttons).toBeUndefined();
});

it("asks when the model claims a date that is not in the letter", async () => {
  answers({ ...evening, dates: [{ ...evening.dates[0], day: "2027-01-13", dayQuote: "am 13.01.2027" }] });
  const result = await ask("Termin aus dem Brief");
  expect(result?.text).toContain("Welches Datum");
  expect(result?.buttons).toBeUndefined();
});

it("says so and returns the monthly question when the model fails", async () => {
  mocks.create.mockRejectedValue(new Error("offline"));
  const result = await ask("Termin aus dem Brief");
  expect(result?.text).toContain("nichts eingetragen");
  expect(result?.buttons).toBeUndefined();
  expect(mocks.release).toHaveBeenCalledTimes(1);
});

it("checks consent and permissions before the letter leaves the server", async () => {
  mocks.consent.mockResolvedValue(false);
  await ask("Termin aus dem Brief");
  mocks.consent.mockResolvedValue(true);
  await ask("Termin aus dem Brief", {}, { ...auth, scopes: ["tasks.read", "tasks.propose"] });
  await ask("Termin aus dem Brief", {}, { ...auth, scopes: ["tasks.read"] });
  await ask("Termin aus dem Brief", { forwarded: true });
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.reserve).not.toHaveBeenCalled();
});

it("stops at the monthly limit", async () => {
  mocks.reserve.mockResolvedValue({ allowed: false });
  expect((await ask("Termin aus dem Brief"))?.text).toContain("Monatslimit");
  expect(mocks.create).not.toHaveBeenCalled();
});

it("leaves „daraus“ to the normal chat when the quoted message is not a document", async () => {
  stored = null;
  expect(await ask("Mach daraus einen Termin")).toBeUndefined();
  expect(await ask("Mach daraus einen Termin", { forwarded: true })).toBeUndefined();
  expect((await ask("Termin aus dem Brief"))?.text).toContain("Ablagebestätigung");
});
