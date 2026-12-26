// @vitest-environment node
import { expect, it } from "vitest";
import { phoneAgenda, phoneLabel, snapshot } from "../iphone";
import { personalRequest } from "../read";
import { open, seal } from "@/lib/whatsapp/config";

const synced = Date.parse("2026-03-28T10:00:00Z");
const base = { from: "2026-03-27T09:00:00.000Z", until: "2026-04-04T10:00:00.000Z" };
const event = { start: "2026-03-29T08:00:00.000Z", end: "2026-03-29T09:00:00.000Z", title: "Klavierstunde", allDay: false };

it("recognizes private Apple Calendar questions", () => {
  for (const text of ["iPhone-Kalender morgen", "Was steht morgen in meinem Apple Kalender?"])
    expect(personalRequest(text)).toEqual({ source: "apple-calendar", tomorrow: true });
});

it("respects Berlin summer time, overlapping events and tomorrow's boundary", () => {
  const events = [event, { ...event, start: base.from, title: "Langes Wochenende", allDay: true },
    { ...event, title: "Nicht morgen", start: "2026-03-29T22:00:00.000Z", end: base.until }];
  const payload = { data: { ...base, events }, synced };
  const result = phoneAgenda(payload, true, synced);
  expect(result).toContain("10:00 · Klavierstunde");
  expect(result).toContain("Ganztägig · Langes Wochenende");
  expect(result).not.toContain("Nicht morgen");
  expect(phoneAgenda(payload, false, synced)).not.toContain("Klavierstunde");
  expect(phoneAgenda(payload, false, synced + 5 * 86400000)).toContain("aktualisieren");
});

it("rejects extra fields, masks codes and binds snapshots to a single actor and connection", () => {
  expect(snapshot.safeParse({ ...base, events: [{ ...event, notes: "privat" }] }).success).toBe(false);
  const data = { ...base, events: [{ ...event, title: "Anmeldung Code 123456" }] };
  expect(phoneAgenda({ data, synced }, true, synced)).not.toContain("123456");
  const config = { key: "ab".repeat(32) };
  const encrypted = seal(config, phoneLabel("a", "b"), data);
  expect(() => open(config, phoneLabel("c", "b"), encrypted)).toThrow();
  expect(() => open(config, phoneLabel("a", "c"), encrypted)).toThrow();
});

it("never describes a truncated day as empty", () => {
  const data = { ...base, events: [], incompleteFrom: event.start };
  expect(phoneAgenda({ data, synced }, true, synced)).toContain("unvollständig");
  expect(phoneAgenda({ data, synced }, false, synced)).toContain("Keine Termine");
});
