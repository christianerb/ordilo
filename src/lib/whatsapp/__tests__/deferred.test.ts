// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { open } from "../config";
import { inbound } from "../messages";
import { waitForFile } from "../documents";

const config = { number: "49123456789", phoneId: "123", access: "", key: randomBytes(32).toString("hex"),
  secret: "", verify: "", version: "v27.0" };
const job = { id: 1, lease: randomUUID(), binding: randomUUID(), event_key: "test", received_at: new Date().toISOString() };
const msg = { command: "text" as const, to: config.number, text: "Wie lange dauert der Film?" };

it("commits an acknowledgement and one encrypted follow-up without retaining the sender in plaintext", async () => {
  const rpc = vi.fn().mockResolvedValue({ data: true });
  const doc = randomUUID();
  expect(await waitForFile({ rpc } as unknown as Parameters<typeof waitForFile>[0], config, job, msg, doc, "Ich lese noch.")).toBeNull();
  const [name, args] = rpc.mock.calls[0];
  expect(name).toBe("wa_wait_for_file");
  expect(JSON.stringify(args)).not.toContain(msg.text);
  expect(JSON.stringify(args)).not.toContain(msg.to);
  expect(inbound.parse(open(config, "inbox:" + args.next_key, args.sealed))).toEqual({ ...msg, command: "other", afterFile: doc });
  expect(open(config, "outbox:test", args.acknowledgement)).toMatchObject({ text: "Ich lese noch.", private: true, deferred: true, statusFile: doc });
});
it("never promises a callback on a rejected checkpoint", async () => {
  const rpc = vi.fn().mockResolvedValue({ data: false });
  expect((await waitForFile({ rpc } as unknown as Parameters<typeof waitForFile>[0], config, job, msg, randomUUID(), "Warte"))?.text)
    .toContain("abgelaufen");
});

it("retains a calendar request only inside the sealed continuation and wakes release after delivery", async () => {
  const rpc = vi.fn().mockResolvedValue({ data: true });
  const doc = randomUUID();
  const question = { ...msg, text: "Trag es als Termin ein" };
  const uploadRead = { language: "de", calendar: { intent: "calendarPreview" as const, source: "b".repeat(64) } };
  const key = "a".repeat(64);
  expect(await waitForFile({ rpc } as unknown as Parameters<typeof waitForFile>[0], config, job,
    question, doc, "Ich lese noch.", uploadRead, key)).toBeNull();
  const [, args] = rpc.mock.calls[0];
  expect(args.next_key).toBe(key);
  expect(JSON.stringify(args)).not.toContain("calendarPreview");
  expect(inbound.parse(open(config, "inbox:" + key, args.sealed))).toMatchObject({
    afterFile: doc, uploadRead, text: question.text,
  });
  expect(open(config, "outbox:test", args.acknowledgement)).toMatchObject({ fileWork: "release", statusFile: doc });
});
