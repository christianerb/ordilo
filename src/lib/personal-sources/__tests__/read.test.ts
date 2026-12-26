// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { personalRequest, readSource } from "../read";

const now = new Date("2026-03-28T10:00:00Z");
afterEach(() => vi.unstubAllGlobals());

it.each([
  ["Welche Passwörter gibt es in Gmail?", undefined],
  ["Sende eine Mail an den Vermieter", undefined],
  ["Zeig mir neue Mails in Gmail", "gmail"],
  ["Was gibt es Neues bei Outlook?", "outlook"],
  ["Was steht morgen in meinem Google Kalender?", "google-calendar"],
  ["Outlook-Kalender heute", "outlook-calendar"],
])("only accepts explicit inbox and calendar reads: %s", (text, source) => {
  expect(personalRequest(text)?.source).toBe(source);
});

it("requests only unread inbox metadata and never displays the body, sender, codes or links", async () => {
  const mock = vi.fn().mockResolvedValueOnce(Response.json({ messages: [{ id: "A" }, { id: "B" }, { id: "C" }] }));
  for (const value of ["Elternabend", "Dein Code ist 402816", "Klick https://example.com"]) {
    mock.mockResolvedValueOnce(Response.json({ internalDate: String(now.getTime()),
      payload: { headers: [{ name: "Subject", value }, { name: "From", value: "private" }] }, snippet: "not-shared" }));
  }
  vi.stubGlobal("fetch", mock);
  const text = await readSource("gmail", "test", false, now);
  expect(text).toContain("Elternabend");
  expect(text).not.toMatch(/402816|example|private|not-shared/);
  expect(mock.mock.calls[0][0]).toContain("labelIds=INBOX&labelIds=UNREAD");
  expect(mock.mock.calls[1][0]).toContain("format=metadata");
  for (const [, init] of mock.mock.calls) expect(init).toMatchObject({ method: "GET", redirect: "error", cache: "no-store" });
});

it("keeps the query and displayed times on the same Berlin day across DST", async () => {
  const mock = vi.fn().mockResolvedValue(Response.json({ items: [
    { summary: "Schulfest", start: { dateTime: "2026-03-29T08:30:00Z" } },
    { summary: "Ferien", start: { date: "2026-03-29" } },
  ] }));
  vi.stubGlobal("fetch", mock);
  const text = await readSource("google-calendar", "test", true, now);
  const url = new URL(mock.mock.calls[0][0]);
  expect(url.searchParams.get("timeMin")).toBe("2026-03-28T23:00:00.000Z");
  expect(url.searchParams.get("timeMax")).toBe("2026-03-29T22:00:00.000Z");
  expect(text).toContain("10:30 Uhr · Schulfest");
  expect(text).toContain("Ganztägig · Ferien");
});

it("reads Outlook metadata and skips cancelled appointments", async () => {
  const event = { start: { dateTime: "2026-03-28T08:30:00.0000000", timeZone: "UTC" }, isAllDay: false };
  const mock = vi.fn().mockResolvedValueOnce(Response.json({ value: [
    { subject: "Rechnung", receivedDateTime: now.toISOString(), body: "privat" },
  ] })).mockResolvedValueOnce(Response.json({ value: [
    { ...event, subject: "Schwimmen", isCancelled: false }, { ...event, subject: "Training", isCancelled: true },
  ] }));
  vi.stubGlobal("fetch", mock);
  const mail = await readSource("outlook", "test", false, now);
  expect(mail).toContain("Rechnung");
  expect(mail).not.toContain("privat");
  const calendar = await readSource("outlook-calendar", "test", false, now);
  expect(calendar).toContain("09:30 Uhr · Schwimmen");
  expect(calendar).not.toContain("Training");
});
