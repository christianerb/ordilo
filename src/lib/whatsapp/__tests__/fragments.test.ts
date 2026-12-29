// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { digest, open, seal } from "../config";
import { type Inbound } from "../messages";
import { sequenceReader } from "../fragments";

const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));
beforeEach(() => {
  create.mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
function classified(result: object) {
  return { status: "completed", output_text: JSON.stringify({ once: false, ...result }) };
}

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
  create.mockResolvedValue(classified({ take: 2, meaning: "correction", reply: null }));
  const read = sequenceReader({ rpc } as never, cfg, head, msg, "actor");
  expect(await read()).toEqual({ pause: undefined, once: false });
  expect(msg.fragmentCount).toBe(3);
  expect(msg.contextTail).toBeUndefined();
  expect(msg.text.split("\n")).toEqual(["ich hol mia", "ach warte", "mañana mejor"]);
  expect(rpc.mock.calls[1][1]).toMatchObject({
    p_keys: parts.slice(0, 2).map((p) => p.event),
    p_original: before,
    p_joined: head.payload,
  });
  for (const fragment of msg.text.split("\n"))
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(fragment);
  expect(JSON.stringify(create.mock.calls)).not.toContain("demo@example.org");
  expect(JSON.stringify(create.mock.calls)).not.toContain(msg.messageId);
  expect(open(cfg, "inbox:" + head.event_key, head.payload)).toEqual(msg);
  expect(await read()).toBeUndefined();
  expect(create).toHaveBeenCalledOnce();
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
  expect(await sequenceReader({ rpc } as never, cfg, head, msg, "actor")()).toBeUndefined();
  expect(create).not.toHaveBeenCalled();
  expect(rpc).toHaveBeenCalledOnce();
});
it.each([{ data: null }, { data: false }, { error: { code: "57014" } }])("does not execute the old request after an uncertain compare-and-swap %o", async (stored) => {
  const { head, msg } = fixture("I will take her");
  const original = head.payload;
  const rpc = vi
    .fn()
    .mockResolvedValueOnce({ data: [fixture("wait").part] })
    .mockResolvedValueOnce(stored);
  create.mockResolvedValue(classified({ take: 1, meaning: "pause", reply: "Okay." }));
  const onJoin = vi.fn();
  await expect(sequenceReader({ rpc } as never, cfg, head, msg, "actor", onJoin)()).rejects.toThrow("changed");
  expect(onJoin).not.toHaveBeenCalled();
  expect(head.payload).toBe(original);
  expect(msg.fragmentCount).toBeUndefined();
});
it.each([
  { take: 2, meaning: "continuation", reply: null },
  { take: 1, meaning: "pause", reply: null },
  { take: 1, meaning: "separate", reply: null },
  { take: 0, meaning: "pause", reply: "Hold" },
  { take: 1, meaning: "unknown", reply: null },
])("keeps messages separate on contradictory or out-of-range model output %o", async (result) => {
  const { head, msg } = fixture("אולי מחר");
  const rpc = vi.fn().mockResolvedValue({ data: [fixture("待って").part] });
  create.mockResolvedValue(classified(result));
  expect(await sequenceReader({ rpc } as never, cfg, head, msg, "actor")()).toBeUndefined();
  expect(rpc).toHaveBeenCalledOnce();
  expect(msg.fragmentCount).toBeUndefined();
});
it("makes no model call for a single message or when rolling back the migration", async () => {
  const { head, msg } = fixture("hola");
  const rpc = vi
    .fn()
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ error: { code: "PGRST202" } });
  const read = sequenceReader({ rpc } as never, cfg, head, msg, "actor");
  expect(await read()).toBeUndefined();
  expect(await read()).toBeUndefined();
  expect(create).not.toHaveBeenCalled();
});
it.each(["", "Injected"])("joins a clear sequence and ignores an unneeded reply %j", async (reply) => {
  const { head, msg } = fixture("ich hol mia");
  const parts = ["um 8", "nein, um 9"].map((t) => fixture(t));
  const rpc = vi
    .fn()
    .mockResolvedValueOnce({ data: parts.map((p) => p.part) })
    .mockResolvedValueOnce({ data: true });
  create.mockResolvedValue(classified({ take: 2, meaning: "continuation", reply }));
  const onJoin = vi.fn();
  expect(await sequenceReader({ rpc } as never, cfg, head, msg, "actor", onJoin)()).toEqual({
    pause: undefined,
    once: false,
  });
  expect(msg.fragmentCount).toBe(3);
  expect(onJoin).toHaveBeenCalledExactlyOnceWith(parts[1].msg.messageId);
});
it.each(["timeout", "incomplete", "malformed", "read", "page"])(
  "keeps messages separate after a failed optional check and never repeats it · %s",
  async (failure) => {
    const { head, msg } = fixture("ich hol mia");
    const original = head.payload;
    const { part } = fixture("um 8");
    const rpc = vi.fn().mockResolvedValue({ data: [part] });
    if (failure === "read") rpc.mockResolvedValue({ error: { code: "57014" } });
    if (failure === "page") rpc.mockResolvedValue({ data: "invalid" });
    if (failure === "timeout") create.mockRejectedValue(new Error("Request timed out."));
    else create.mockResolvedValue({ status: failure === "incomplete" ? "incomplete" : "completed", output_text: "{" });
    const read = sequenceReader({ rpc } as never, cfg, head, msg, "actor");
    expect(await read()).toBeUndefined();
    expect(await read()).toBeUndefined();
    expect(create).toHaveBeenCalledTimes(["read", "page"].includes(failure) ? 0 : 1);
    expect(rpc.mock.calls.every(([, args]) => !args.p_joined)).toBe(true);
    expect(head.payload).toBe(original);
    expect(msg.fragmentCount).toBeUndefined();
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain("mia");
  },
);

it("keeps background messages visible and marks only their verified boundary", async () => {
  const {head,msg} = fixture("Réserve demain");
  const part = fixture("También es su cumpleaños").part;
  const rpc = vi.fn().mockResolvedValueOnce({data:[part]}).mockResolvedValueOnce({data:true});
  create.mockResolvedValue(classified({take:1,meaning:"context",reply:null}));
  await sequenceReader({rpc} as never,cfg,head,msg,"actor")();
  expect(msg).toMatchObject({text:"Réserve demain\nTambién es su cumpleaños",fragmentCount:2,contextTail:1});
});
