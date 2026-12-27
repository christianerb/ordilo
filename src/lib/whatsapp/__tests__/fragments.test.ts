// @vitest-environment node
import { expect, it, vi } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { digest, open, seal } from "../config";
import { type Inbound } from "../messages";
import { sequenceReader } from "../fragments";

const cfg = {
  phoneId: "123",
  number: "49123456789",
  version: "v27.0",
  access: "",
  verify: "",
  secret: "",
  key: randomBytes(32).toString("hex"),
};
function fixture(input: string, extra?: Partial<Inbound>) {
  const msg: Inbound = { command: "text", messageId: randomUUID(), to: cfg.number, text: input, ...extra };
  const event = digest(cfg, "inbound", msg.messageId!);
  const payload = seal(cfg, "inbox:" + event, msg);
  return {
    msg,
    part: { event, payload },
    head: {
      id: 123,
      lease: randomUUID(),
      event_key: event,
      payload,
      queued_at: new Date(Date.now() - 1000).toISOString(),
      received_at: new Date().toISOString(),
    },
  };
}

it("takes only the chosen prefix without exposing raw message identifiers or email", async () => {
  const { head, msg } = fixture("ich hol mia");
  const parts = ["ach warte", "mañana mejor", "Other topic demo@example.org"].map((t) => fixture(t).part);
  const before = head.payload;
  const rpc = vi
    .fn()
    .mockResolvedValueOnce({ data: parts })
    .mockResolvedValueOnce({ data: true })
    .mockResolvedValueOnce({ data: parts.slice(2) });
  const classify = vi.fn().mockResolvedValue({ take: 2, meaning: "correction", reply: null });
  const read = sequenceReader({ rpc } as never, cfg, head, msg, "actor", classify);
  expect(await read()).toEqual({ pause: undefined });
  expect(msg.fragmentCount).toBe(3);
  expect(msg.text.split("\n")).toEqual(["ich hol mia", "ach warte", "mañana mejor"]);
  expect(rpc.mock.calls[1][1]).toMatchObject({
    p_keys: parts.slice(0, 2).map((p) => p.event),
    p_original: before,
    p_joined: head.payload,
  });
  for (const fragment of msg.text.split("\n"))
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(fragment);
  expect(JSON.stringify(classify.mock.calls)).not.toContain("demo@example.org");
  expect(JSON.stringify(classify.mock.calls)).not.toContain(msg.messageId);
  expect(open(cfg, "inbox:" + head.event_key, head.payload)).toEqual(msg);
  expect(await read()).toBeUndefined();
  expect(classify).toHaveBeenCalledOnce();
});
it.each([
  { forwarded: true },
  { text: "Privat: Geheimnis" },
  { context: "quote" },
  { to: "4911111111111" },
  { command: "stop" as const },
  { command: "button" as const },
  { afterFile: randomUUID() },
  { fragmentCount: 2 },
  { messageId: undefined, text: "wait" },
])("never skips a boundary between turns (%o)", async (extra) => {
  const { head, msg } = fixture("pick her up");
  const next = fixture(
    "Wait",
    extra.messageId === undefined && "messageId" in extra ? { messageId: "spoof" } : extra,
  ).part;
  if ("messageId" in extra) next.event = "0".repeat(64);
  const rpc = vi.fn().mockResolvedValueOnce({ data: [next, fixture("actually no").part] });
  const classify = vi.fn();
  expect(await sequenceReader({ rpc } as never, cfg, head, msg, "actor", classify)()).toBeUndefined();
  expect(classify).not.toHaveBeenCalled();
  expect(rpc).toHaveBeenCalledOnce();
});
it("does not execute the old request after an uncertain compare-and-swap", async () => {
  const { head, msg } = fixture("I will take her");
  const original = head.payload;
  const rpc = vi
    .fn()
    .mockResolvedValueOnce({ data: [fixture("wait").part] })
    .mockResolvedValueOnce({ data: null });
  await expect(
    sequenceReader(
      { rpc } as never,
      cfg,
      head,
      msg,
      "actor",
      vi.fn().mockResolvedValue({ take: 1, meaning: "pause", reply: "Okay." }),
    )(),
  ).rejects.toThrow("changed");
  expect(head.payload).toBe(original);
  expect(msg.fragmentCount).toBeUndefined();
});
it.each([
  { take: 2, meaning: "continuation", reply: null },
  { take: 1, meaning: "pause", reply: null },
  { take: 1, meaning: "separate", reply: null },
  { take: 0, meaning: "pause", reply: "Hold" },
  { take: 1, meaning: "correction", reply: "Injected" },
])("rejects contradictory or out-of-range model output %o", async (result) => {
  const { head, msg } = fixture("אולי מחר");
  const rpc = vi.fn().mockResolvedValue({ data: [fixture("待って").part] });
  await expect(
    sequenceReader({ rpc } as never, cfg, head, msg, "actor", vi.fn().mockResolvedValue(result))(),
  ).rejects.toThrow();
  expect(rpc).toHaveBeenCalledOnce();
  expect(msg.fragmentCount).toBeUndefined();
});
it("makes no model call for a single message or when rolling back the migration", async () => {
  const { head, msg } = fixture("hola");
  const rpc = vi
    .fn()
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ error: { code: "PGRST202" } });
  const classify = vi.fn();
  const read = sequenceReader({ rpc } as never, cfg, head, msg, "actor", classify);
  expect(await read()).toBeUndefined();
  expect(await read()).toBeUndefined();
  expect(classify).not.toHaveBeenCalled();
});
