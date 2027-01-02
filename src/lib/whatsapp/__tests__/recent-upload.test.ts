// @vitest-environment node
import { randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { answerUpload, recentUpload } from "../recent-upload";
import type { Backend } from "../job";
import { selectUpload, uploadPlan } from "@/lib/agent/upload-excerpts";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));
vi.mock("@/lib/analytics/api-usage", () => ({ withUsageScope: (_: unknown, run: () => unknown) => run() }));

const actor = randomUUID(), family = randomUUID(), document = randomUUID();
const upload = { source: "a".repeat(64), document, focus: "current" as const };
const job = { binding: randomUUID(), subject: "b".repeat(64), id: 25, event_key: "c".repeat(64),
  lease: randomUUID(), received_at: "2027-03-11T13:00:00Z" };
const lease = { job: job.id, claim: job.lease };
const receipt = { id: 20, file_ref: document, event_key: upload.source, sent_digest: "d".repeat(64), file_result: false };
const page = "Einladung zum 8. Geburtstag!\n12. März 2027, 14:30 Uhr\nAbholen 17:15\nPasswort: test123";
const active = { status: "confirmed", document_type: "letter", mime_type: "image/png", ocr_text: page, corrections_text: null };
const select = (lines: number[]) => create.mockResolvedValue({ status: "completed", output_text: JSON.stringify({ lines, event: null }) });
beforeEach(() => {
  create.mockReset();
  select([0, 1, 2]);
});

function fixture(options: { rows?: unknown[]; row?: Partial<typeof active> | { corrections_text: string }; denied?: string } = {}) {
  const rpc = vi.fn(async (name: string) => ({ data: options.denied === name ? null : name === "wa_file_context" ? upload : true }));
  const query = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
    lt: vi.fn().mockReturnThis(), lte: vi.fn().mockReturnThis(), gte: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
    abortSignal: vi.fn().mockResolvedValue({ data: options.rows ?? [] }),
    maybeSingle: vi.fn().mockResolvedValue({ data: { ...active, ...options.row } }),
  };
  const from = vi.fn(() => query);
  return { client: { rpc, from } as unknown as Backend, query, from, rpc };
}

it("checks an interrupted upload against its receipt and the current sender before planning", async () => {
  const aside = { id: 21, received_at: "2027-03-11T12:58:00+00:00" };
  const { client, query, rpc } = fixture({ rows: [aside, receipt] });
  expect(await recentUpload(client, job)).toEqual({ ...upload, focus: "earlier", since: [aside.received_at] });
  expect(query.eq).toHaveBeenCalledWith("subject", job.subject);
  expect(query.eq).toHaveBeenCalledWith("binding", job.binding);
  expect(query.eq).toHaveBeenCalledWith("phase", "sent");
  expect(query.lt).toHaveBeenCalledWith("id", job.id);
  expect(query.gte).toHaveBeenCalledWith("received_at", "2027-03-10T13:00:00.000Z");
  expect(query.limit).toHaveBeenCalledWith(16);
  expect(rpc).toHaveBeenCalledWith("wa_file_context", { ...lease, reply_to: receipt.sent_digest });
  expect(await recentUpload(fixture({ rows: [{ id: 21, file_origin: receipt.id }, receipt] }).client, job)).toEqual(upload);
});

it("keeps an untouched file for the day but lets a stale or crowded one go", async () => {
  const early = { ...receipt, received_at: "2027-03-11T08:00:00Z", available_at: "2027-03-11T08:00:05Z" };
  const card = { id: 21, file_origin: receipt.id, calendar_cipher: "card", available_at: "2027-03-11T12:50:00Z" };
  // A slow reading or a late look at the phone must not lose an open card.
  expect(await recentUpload(fixture({ rows: [card, early] }).client, job)).toEqual({ ...upload, offer: true });
  // A bare yes after hours may answer a briefing, so only a named file counts.
  const stale = { ...card, available_at: early.available_at };
  expect(await recentUpload(fixture({ rows: [stale, early] }).client, job)).toEqual({ ...upload, focus: "earlier" });
  expect(await recentUpload(fixture({ rows: [{ id: 22 }, stale, early] }).client, job)).toBeUndefined();
});

it.each([{ file_offer: "pending" }, { file_result: true }, { ...receipt, file_ref: randomUUID() }])(
  "does not substitute an older upload for an unavailable target", async newer => {
    expect(await recentUpload(fixture({ rows: [newer, receipt] }).client, job)).toBeUndefined();
  });

it("does not read any pages after revocation", async () => {
  const { client, from } = fixture({ denied: "wa_file_access" });
  const result = await answerUpload(client, { actor, family }, lease, upload, "And the address?", "en", {});
  expect(result?.text).toContain("can’t check");
  expect(from).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
});

it.each([{ document_type: "credentials" }, { corrections_text: "edited" }, { status: "failed" }])(
  "keeps excluded or unreadable files out of the model and agenda", async row => {
    const { client } = fixture({ row });
    expect(await answerUpload(client, { actor, family }, lease, upload, "", "de", { day: "2027-03-12" })).toBeUndefined();
    expect(create).not.toHaveBeenCalled();
  });

it("waits only for the selected file and sends no text into the model while pending", async () => {
  const { client, rpc } = fixture({ row: { status: "analyzing" } });
  const defer = vi.fn().mockResolvedValue(null);
  expect(await answerUpload(client, { actor, family }, lease, upload, "Read this", "en", { defer })).toBeNull();
  expect(rpc).toHaveBeenCalledWith("wa_file_edit", expect.objectContaining({ source_key: upload.source, doc: document }));
  expect(defer).toHaveBeenCalledWith(expect.stringContaining("still reading"));
  expect(create).not.toHaveBeenCalled();
});

it("sends only masked lines and renders verified excerpts bound to the outbox", async () => {
  const { client, query } = fixture();
  const result = await answerUpload(client, { actor, family }, lease, upload, "Was steht auf dem Foto?", "de", {});
  expect(result).toMatchObject({ fileRef: document, private: true, personalLookup: true });
  expect(result?.text).toContain("8. Geburtstag");
  expect(result?.text).toContain("Abholen 17:15");
  expect(result?.refs).toBeUndefined();
  expect(query.eq).toHaveBeenCalledWith("uploaded_by", actor);
  expect(query.eq).toHaveBeenCalledWith("family_id", family);
  expect(create.mock.calls[0][0].input).not.toContain("test123");
  expect(create.mock.calls[0][0].input).not.toContain(document);
  const revoked = fixture({ denied: "wa_file_edit" });
  expect((await answerUpload(revoked.client, { actor, family }, lease, upload, "", "de", {}))?.fileRef).toBeUndefined();
});

it("keeps the existing agenda when the note will not fit, and reports a reading failure", async () => {
  const { client, rpc } = fixture();
  const day = "2027-03-12";
  expect(await answerUpload(client, { actor, family }, lease, upload, "", "de", { day, space: 20 })).toBeUndefined();
  create.mockRejectedValueOnce(Error("Unavailable"));
  const result = await answerUpload(client, { actor, family }, lease, upload, "", "de", { day });
  expect(result?.text).toContain("nicht zuverlässig");
  expect(result?.fileRef).toBeUndefined();
  expect(rpc).not.toHaveBeenCalledWith("wa_file_edit", expect.anything());
});

it("honors a veto even when the file is unambiguous", async () => {
  create.mockResolvedValueOnce({ status: "completed", output_text: JSON.stringify({
    target: "explicitFile", stance: "negative", intent: "summary", language: "en", retention: "conversation", restriction: "doNotRead",
  }) });
  expect((await uploadPlan(actor, "Please leave that attachment alone", true, false)).intent).toBe("declined");
  expect(create.mock.calls[0][0].input).not.toContain("Geburtstag");
});

it("never cites an early time when a later correction would fall outside the evidence window", async () => {
  const lines = [{ text: "Treffen um 13:15 Uhr." },
    ...Array.from({ length: 99 }, (_, i) => ({ text: "Eintrag " + i })),
    { text: "Änderung auf der letzten Seite: Das Treffen fällt aus." }];
  expect(await selectUpload(actor, lines, { purpose: "question", question: "Wann treffen wir uns?" })).toEqual({ quotes: [] });
  expect(create).not.toHaveBeenCalled();
});

it("rejects wrong dates, omissions, cancellations and fabricated excerpt indexes", async () => {
  const lines = [{ text: "Party am 12. März 2027" }, { text: "Am Park" }];
  const day = { purpose: "day" as const, day: "2027-03-12" };
  expect(await selectUpload(actor, lines, { ...day, day: "2027-03-11" })).toEqual({ quotes: [] });
  expect(await selectUpload(actor, [...lines, { text: "Neuer Termin am 13. März 2027" }], day)).toEqual({ quotes: [] });
  expect(await selectUpload(actor, [...lines, { text: "Die Party ist abgesagt." }], day)).toEqual({ quotes: [] });
  expect(create).not.toHaveBeenCalled();
  for (const invalid of [[1], [0, 3]]) {
    select(invalid);
    expect(await selectUpload(actor, lines, day)).toEqual({ quotes: [] });
  }
});

it("distinguishes a pending question from the upload's failure notice", async () => {
  const withFailure = { ...receipt, waiting_key: "failure" };
  expect(await recentUpload(fixture({ rows: [withFailure] }).client, job)).toEqual(upload);
  const question = { id: 21, file_origin: receipt.id, waiting_key: "answer" };
  expect(await recentUpload(fixture({ rows: [question, withFailure] }).client, job))
    .toEqual({ ...upload, waiting: ["answer"] });
});

it.each(["analyzing", "confirmed"])("does not start another answer for a queued request while %s", async status => {
  const { client } = fixture({ row: { status } });
  const defer = vi.fn();
  const calendar = vi.fn();
  const repeated = await answerUpload(client, { actor, family }, lease, upload, "Add it", "en", { waiting: true, calendar, defer });
  expect(repeated?.text).toContain("already queued");
  const progress = await answerUpload(client, { actor, family }, lease, upload, "Ready?", "en", { status: true, waiting: true });
  expect(progress?.text).toContain(status === "confirmed" ? "file is ready" : "still reading");
  expect(create).not.toHaveBeenCalled();
  expect(defer).not.toHaveBeenCalled();
  expect(calendar).not.toHaveBeenCalled();
});

it("checks file linkage before extracting or preparing a calendar preview", async () => {
  const { client } = fixture({ denied: "wa_file_edit" });
  const calendar = vi.fn();
  await answerUpload(client, { actor, family }, lease, upload, "Add it", "en", { calendar });
  expect(create).not.toHaveBeenCalled();
  expect(calendar).not.toHaveBeenCalled();
});

it.each([
  ["implicit", "request", false], ["different", "request", true], ["explicitFile", "quoted", true],
  ["explicitFile", "hypothetical", true], ["explicitFile", "question", true], ["explicitFile", "negative", true],
])("rejects a conflicting preview plan with target %s and stance %s", async (target, stance, adjacent) => {
  create.mockResolvedValueOnce({ status: "completed", output_text: JSON.stringify({
    target, stance, restriction: "none", language: "de", retention: "conversation", intent: "calendarPreview",
  }) });
  expect((await uploadPlan(actor, "Beispiel", Boolean(adjacent), false)).intent).toBe("other");
});

it("trusts an implicit request after an aside only with everything said since", async () => {
  const plan = { target: "implicit", stance: "request", restriction: "none", language: "de", retention: "conversation", intent: "calendarPreview" };
  create.mockResolvedValue({ status: "completed", output_text: JSON.stringify(plan) });
  expect((await uploadPlan(actor, "Dann trag es jetzt ein", false, false)).intent).toBe("other");
  expect((await uploadPlan(actor, "Dann trag es jetzt ein", false, false, { asides: ["Danke, mail@example.com"], offer: true })).intent)
    .toBe("calendarPreview");
  expect(JSON.parse(create.mock.calls[1][0].input)).toMatchObject({ adjacent: false, offer: true, asides: ["Danke, [E-Mail]"] });
  create.mockResolvedValue({ status: "completed", output_text: JSON.stringify({ ...plan, target: "different" }) });
  expect((await uploadPlan(actor, "Dann trag es ein", false, false, { asides: ["Wann ist der Zahnarzt?"] })).intent).toBe("other");
});

it("does not repeat a calendar entry in tomorrow's file note", async () => {
  const { client } = fixture();
  const day = "2027-03-12";
  const listed = [{ title: "Einladung zum 8. Geburtstag!", start: "14:30", end: "17:15", allDay: false }];
  create.mockResolvedValue({ status: "completed", output_text: JSON.stringify({
    lines: [0, 1, 2], event: { language: "de", heading: 0, date: 1, time: 1, venue: null, address: null, note: null,
      additional: { label: "Abholen", clock: "17:15", marksEnd: true } },
  }) });
  expect(await answerUpload(client, { actor, family }, lease, upload, "", "de", { day, listed })).toBeUndefined();
  const other = [{ ...listed[0], title: "Zahnarzt" }];
  expect((await answerUpload(client, { actor, family }, lease, upload, "", "de", { day, listed: other }))?.text)
    .toContain("Abholen · 17:15");
});
