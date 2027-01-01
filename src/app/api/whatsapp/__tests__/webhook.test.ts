// @vitest-environment node
import { createHmac, randomBytes } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "../webhook/route";
import { POST as link } from "../link/route";
import { whatsappConfig, open, seal, digest } from "@/lib/whatsapp/config";
import { drainWhatsApp } from "@/lib/whatsapp/worker";

const { rpc, after, id } = vi.hoisted(() => ({ rpc: vi.fn(), after: vi.fn(), id: "660e8400-e29b-41d4-a716-446655440001" }));
vi.mock("next/server", () => ({ after }));
vi.mock("@/lib/supabase/admin", () => ({ createClient: () => ({ rpc }) }));
vi.mock("@/lib/auth/require-user", () => ({ requireUser: async () => ({ status: null }) }));
vi.mock("@/lib/supabase/server", () => ({ getBearerToken: () => null, createClient: () => ({ rpc }) }));

const origin = "https://ordilo.example";
const number = "49123456789";
const secret = randomBytes(32).toString("hex");
beforeEach(() => {
  vi.resetAllMocks();
  for (const [key, value] of Object.entries({
    APP_SECRET: secret, VERIFY_TOKEN: secret, ACCESS_TOKEN: secret, DATA_KEY: secret,
    NUMBER: number, PHONE_NUMBER_ID: "123", GRAPH_VERSION: "v23.0",
  })) vi.stubEnv("WHATSAPP_" + key, value);
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "0");
  vi.stubEnv("ORDILO_AGENT_LEARNING_BINDING", "0");
  rpc.mockResolvedValue({ data: true });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

function webhook(text: string, phone = "123", valid = true, context?: Record<string, boolean>) {
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{
    field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: phone },
      messages: [{ id: "msg", from: number, timestamp: "1797422400", type: "text", context, text: { body: text } }] },
  }] }] });
  const signature = createHmac("sha256", secret).update(valid ? body : body + " ").digest("hex");
  return POST(new Request(origin, { method: "POST", body, headers: { "x-hub-signature-256": "sha256=" + signature } }));
}

it("verifies the raw body and receiver before acknowledging a durable event", async () => {
  expect(await GET(new Request(origin + "?hub.mode=subscribe&hub.verify_token=" + secret + "&hub.challenge=abc")).text()).toBe("abc");
  expect((await webhook("Test", "123", false)).status).toBe(403);
  expect((await webhook("Test", "456")).status).toBe(200);
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValueOnce({ error: {} });
  expect((await webhook("Offene Aufgaben")).status).toBe(503);
  expect(after).not.toHaveBeenCalled();
  expect((await webhook("Offene Aufgaben")).status).toBe(200);
  expect(after).toHaveBeenCalledOnce();
  const [, row] = rpc.mock.calls[1];
  expect(row.event_id).toBe(rpc.mock.calls[0][1].event_id);
  expect(JSON.stringify(row)).not.toContain(number);
  expect(JSON.stringify(row)).not.toContain("Offene Aufgaben");
  expect(() => open(whatsappConfig()!, "wrong", row.sealed)).toThrow();
});

it.each([
  ["Stopp!", undefined, "stop"], [" STOP. ", undefined, "stop"], ["stop!!", undefined, "stop"],
  ["Stopp?", undefined, "text"], ["„Stopp“", undefined, "text"], ["Stopp, doch erst morgen", undefined, "text"],
  ["Stop", { forwarded: true }, "text"], ["Stopp!", { frequently_forwarded: true }, "text"],
] as const)("limits disconnect to a direct standalone control in %s", async (text, context, command) => {
  expect((await webhook(text, "123", true, context)).status).toBe(200);
  const [, row] = rpc.mock.calls[0];
  expect(row.command).toBe(command);
  expect(open(whatsappConfig()!, "inbox:" + row.event_id, row.sealed))
    .toMatchObject({ command, text: command === "stop" ? "" : text });
});

it("pairs using only the code digest and rejects a different browser origin", async () => {
  const request = (from: string) => new Request(origin, {
    method: "POST", headers: { origin: from }, body: JSON.stringify({ familyId: id }),
  });
  expect((await link(request("https://other.invalid"))).status).toBe(403);
  const url = new URL((await (await link(request(origin))).json()).url);
  const text = url.searchParams.get("text")!;
  await webhook(text);
  expect(rpc.mock.calls[1][1].code_digest).toBe(rpc.mock.calls[0][1].code_digest);
  expect(JSON.stringify(rpc.mock.calls)).not.toContain(text.slice(7));
});

it.each([true, false])("dispatches planned children but never replays their joined parent, child=%s", async child => {
  const config = whatsappConfig()!;
  const mod = await import("@/lib/whatsapp/dialog");
  const plan = vi.spyOn(mod, "dialog").mockResolvedValue(null);
  const auth = { actor: id, family: id, scopes: ["tasks.read", "tasks.propose"] };
  const part = { action: "create", title: "Llamar", match: null, due: null, clearDue: false, from: null, through: null };
  const joined = { command: "text", text: "Llamar\ny escribir", to: number, fragmentCount: 2, ...(child && { part }) };
  const event = digest(config, "part", "joined:0");
  const queue = [{ id: 1, subject: digest(config, "sender", number), binding: id, lease: id,
    event_key: event, received_at: new Date().toISOString(), phase: "inbox", attempts: child ? 1 : 2,
    payload: seal(config, "inbox:" + event, joined) }];
  rpc.mockImplementation(name => {
    if (name === "wa_claim_job") return { data: queue.shift() };
    if (name === "wa_authority") return { data: auth };
    return { data: true };
  });
  try {
    await drainWhatsApp({ rpc } as never);
    expect(plan).toHaveBeenCalledTimes(child ? 1 : 0);
    if (child) expect(plan.mock.calls[0][4]).toMatchObject({ fragmentCount: 2, part });
    else expect(rpc.mock.calls.some(([k, a]) => k === "wa_finish" && a.outcome === "outbox")).toBe(true);
    expect(rpc.mock.calls.map(([k]) => k)).not.toContain("wa_reserve");
  } finally {
    plan.mockRestore();
  }
});

it.each(["proposal", "calendar", "expired", "none"])("recovers what a combined turn already prepared without reading it again, %s", async saved => {
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", id);
  vi.stubEnv("ORDILO_AGENT_LOOP", "1");
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", number);
  const config = whatsappConfig()!;
  const model = vi.fn();
  vi.stubGlobal("fetch", model);
  const event = digest(config, "inbound", "incoming-id");
  const draft = { action: "create", title: "Mia abholen", day: "2027-04-12", start: "09:00", end: "10:00", repeat: "none" };
  const queue = [{ id: 1, subject: digest(config, "sender", number), binding: id, lease: id, event_key: event,
    received_at: new Date().toISOString(), phase: "inbox", attempts: 2, proposal_id: saved === "proposal" ? id : null,
    payload: seal(config, "inbox:" + event, { command: "text", messageId: "incoming-id", to: number, fragmentCount: 2,
      text: "Termin Mia abholen 12.4.2027 um 8 Uhr\nTermin Mia abholen 12.4.2027 um 9 Uhr" }) }];
  let output = "";
  rpc.mockImplementation((name, args) => {
    if (name === "wa_claim_job") return { data: queue.shift() };
    if (name === "wa_authority") return { data: { actor: id, family: id, scopes: ["tasks.read", "tasks.propose"] } };
    if (name === "wa_prepare") return { data: { action: "tasks.create", values: { title: "Kuchen backen" },
      title: null, due: null, expires: new Date(Date.now() + 60000).toISOString() } };
    if (name === "wa_calendar") return { data: saved === "calendar" ? seal(config, "calendar:" + event, draft)
      : saved === "expired" ? "expired" : null };
    if (args.content) output = args.content;
    return { data: true };
  });
  const slot = vi.spyOn(await import("@/lib/agent/availability"), "checkSlot").mockResolvedValue("");
  try {
    await drainWhatsApp({ rpc } as never);
    const answer = open(config, "outbox:" + event, output) as { text: string; buttons?: unknown[] };
    expect(answer.text).toContain({ proposal: "Kuchen backen", calendar: "Soll ich „Mia abholen“ am 12.04.2027 von 09:00",
      expired: "nicht mehr gültig", none: "noch einmal" }[saved]);
    expect(answer.buttons?.length).toBe(["proposal", "calendar"].includes(saved) ? 2 : undefined);
    // Neither a component command nor a second plan may run.
    expect(rpc.mock.calls.filter(([name]) => name === "wa_calendar").map(([, args]) => args.operation))
      .toEqual(saved === "proposal" ? [] : ["resume"]);
    expect(rpc.mock.calls.filter(([name]) => name === "wa_prepare").map(([, args]) => args.command))
      .toEqual(saved === "proposal" ? [{}] : []);
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain("wa_reserve");
    expect(model).not.toHaveBeenCalled();
  } finally { slot.mockRestore(); }
});

it("does not resume a calendar preview after calendar access was withdrawn", async () => {
  const config = whatsappConfig()!;
  const event = digest(config, "inbound", "incoming-id");
  const queue = [{ id: 1, subject: digest(config, "sender", number), binding: id, lease: id, event_key: event,
    received_at: new Date().toISOString(), phase: "inbox", attempts: 2,
    payload: seal(config, "inbox:" + event, { command: "text", text: "A\nB", to: number, fragmentCount: 2 }) }];
  rpc.mockImplementation(name => ({ data: name === "wa_claim_job" ? queue.shift()
    : name === "wa_authority" ? { actor: id, family: id, scopes: ["tasks.read"] } : true }));
  await drainWhatsApp({ rpc } as never);
  expect(rpc.mock.calls.map(([name]) => name)).not.toContain("wa_calendar");
  expect(rpc).toHaveBeenCalledWith("wa_finish", expect.objectContaining({ outcome: "outbox" }));
});

it.each(["joined", "failed", "unclear"])("marks the last joined message as read only after the join, %s", async mode => {
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", id);
  vi.stubEnv("ORDILO_AGENT_LOOP", "1");
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", number);
  const config = whatsappConfig()!;
  const message = (messageId: string, text: string) => {
    const event = digest(config, "inbound", messageId);
    return { event, payload: seal(config, "inbox:" + event, { command: "text", messageId, to: number, text }) };
  };
  const head = message("incoming-id", "Kannst du Mia abholen eintragen?");
  const parts = [message("second-id", "ach"), message("third-id", "warte kurz")];
  const queue = [{ id: 1, subject: digest(config, "sender", number), binding: id, lease: id, event_key: head.event,
    received_at: new Date().toISOString(), queued_at: new Date().toISOString(), phase: "inbox", attempts: 1, payload: head.payload }];
  const order: string[] = [];
  let output = "";
  rpc.mockImplementation((name, args) => {
    if (name === "wa_claim_job") return { data: queue.shift() };
    if (name === "wa_authority") return { data: { actor: id, family: id, scopes: ["tasks.read", "tasks.propose"] } };
    if (name === "wa_fragments" && args.p_joined) { order.push("join"); return { data: mode !== "unclear" }; }
    if (name === "wa_fragments") return { data: parts };
    if (name === "wa_memory_read") return { data: { revision: null, sealed: null } };
    if (name === "wa_agent_outbox") output = args.content;
    if (name === "wa_finish" && args.content) output = args.content;
    return { data: ["wa_reserve", "wa_finish", "wa_agent_outbox"].includes(name) ? true : null };
  });
  const consent = vi.spyOn(await import("@/lib/ai/consent"), "hasAiDataSharingConsent").mockResolvedValue(true);
  const receipts: Record<string, unknown>[] = [];
  vi.stubEnv("OPENAI_API_KEY", "test");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: { body: string }) => {
    if (!String(url).startsWith("https://graph.facebook.com/")) return Response.json({ object: "response", status: "completed",
      output: [{ type: "message", content: [{ type: "output_text",
        text: JSON.stringify({ take: 2, meaning: "pause", reply: "Klar, ich warte.", once: false }) }] }] });
    const body = JSON.parse(init.body);
    receipts.push(body);
    order.push(body.message_id);
    if (mode === "failed" && body.message_id === "third-id") throw new Error("offline");
    return Response.json({ success: true });
  }));
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    await drainWhatsApp({ rpc } as never);
    expect(order).toEqual(mode === "unclear" ? ["incoming-id", "join"] : ["incoming-id", "join", "third-id"]);
    expect(open(config, "outbox:" + head.event, output)).toMatchObject({
      text: mode === "unclear" ? expect.stringContaining("nicht verstehen") : "Klar, ich warte." });
    if (mode !== "unclear") expect(receipts[1]).toEqual({ messaging_product: "whatsapp", status: "read", message_id: "third-id" });
    for (const value of ["incoming-id", "second-id", "third-id", number, "warte"])
      expect(JSON.stringify([info.mock.calls, warn.mock.calls])).not.toContain(value);
  } finally { consent.mockRestore(); info.mockRestore(); warn.mockRestore(); }
});

it.each([true, false])("checks authority again immediately before sending, valid=%s", async allowed => {
  const config = whatsappConfig()!;
  const send = vi.fn().mockResolvedValue(Response.json({ messages: [{ id: "sent" }] }));
  vi.stubGlobal("fetch", send);
  const auth = { actor: id, family: id, scopes: ["tasks.read"] };
  const common = { id: 1, subject: digest(config, "sender", number), binding: id, event_key: "e", lease: id, received_at: new Date().toISOString() };
  const queue = [{ ...common, phase: "inbox", payload: seal(config, "inbox:e", { command: "text", text: "Offene Aufgaben", to: number }) }];
  let checks = 0;
  rpc.mockImplementation((name, args) => {
    if (name === "wa_claim_job") return { data: queue.shift() };
    if (name === "wa_authority") return { data: ++checks === 1 || allowed ? auth : null };
    if (name === "channel_tasks") return { data: { tasks: [{ id, status: "open", due_date: null, title: "Test" }] } };
    if (args.outcome === "outbox") queue.push({ ...common, phase: "outbox", payload: args.content });
    return { data: true };
  });
  await drainWhatsApp({ rpc } as never);
  expect(send).toHaveBeenCalledTimes(allowed ? 1 : 0);
  expect(rpc.mock.calls.some(([, a]) => a.outcome === (allowed ? "sent" : "dead"))).toBe(true);
});

it.each([
  ["rejected", 401, { error: { code: 190, error_subcode: 463, message: number } }, { code: 190, subcode: 463 }],
  ["rejected", 429, { error: { code: number, error_subcode: Number(number) } }, {}],
  ["rejected", 503, null, {}],
  ["rejected", 408, null, {}],
  ["rejected", 400, { error: { code: 131047 } }, { code: 131047 }],
  ["invalid_response", 200, { messages: [] }, {}],
  ["timeout", null, null, {}],
  ["network", null, null, {}],
  ["accepted", 200, { messages: [{ id: number }] }, {}],
  ["accepted", 200, { messages: [{ id: "" }] }, {}],
] as const)("reports only safe delivery diagnostics for %s (%s)", async (reason, status, body, codes) => {
  const log = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    const config = whatsappConfig()!;
    const event = "test-event";
    const job = {
      id: 1, subject: digest(config, "sender", number), binding: null, event_key: event,
      lease: id, received_at: new Date().toISOString(), phase: "outbox", attempts: 2,
      payload: seal(config, "outbox:" + event, { to: number, text: secret, private: false }),
    };
    rpc.mockResolvedValueOnce({ data: job }).mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: null });
    vi.stubGlobal("fetch", async () => {
      if (!status) throw reason === "timeout" ? new DOMException(secret, "TimeoutError") : new Error(secret);
      return body ? Response.json(body, { status }) : new Response(secret, { status });
    });
    await drainWhatsApp({ rpc } as never);
    const sent = reason === "accepted";
    const retry = status === 401 || status === 429;
    expect(rpc.mock.calls[1][1].outcome).toBe(sent ? "sent" : retry ? "retry" : "dead");
    expect(JSON.stringify(log.mock.calls)).not.toContain(number);
    expect(JSON.stringify(log.mock.calls)).not.toContain(secret);
    expect(log.mock.calls).toEqual(sent ? [] : [["whatsapp.delivery_failed", { reason, status, attempt: 2, ...codes }]]);
  } finally {
    log.mockRestore();
  }
});

it.each([
  ["pair", "", "Verbindungen"],
  ["stop", "Stopp", "getrennt"],
  ["text", "Hilfe", "Offene Aufgaben"],
])("keeps %s available without model or connection", async (command, text, expected) => {
  const config = whatsappConfig()!;
  const job = { id: 1, subject: digest(config, "sender", number), binding: command === "pair" ? id : null,
    event_key: "test", phase: "inbox", lease: id, received_at: new Date().toISOString(),
    payload: seal(config, "inbox:test", { command, text, to: number }) };
  rpc.mockResolvedValueOnce({ data: job }).mockResolvedValueOnce({ data: null })
    .mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: null });
  await drainWhatsApp({ rpc } as never);
  const output = open(config, "outbox:test", rpc.mock.calls[2][1].content);
  expect(output).toMatchObject({ text: expect.stringContaining(expected), private: false });
  expect(rpc.mock.calls.map(([name]) => name)).toEqual(["wa_claim_job", "wa_authority", "wa_finish", "wa_claim_job"]);
});

it("drops a queued note list when its revision has been erased", async () => {
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", id);
  const config = whatsappConfig()!;
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  rpc.mockResolvedValueOnce({ data: {
    id: 1, subject: digest(config, "sender", number), binding: id, event_key: "e", lease: id,
    received_at: new Date().toISOString(), phase: "outbox",
    payload: seal(config, "outbox:e", { to: number, text: "Notiz", private: true, memoryRevision: id }),
  } }).mockResolvedValueOnce({ data: { actor: id, family: id, scopes: ["tasks.read"] } })
    .mockResolvedValueOnce({ data: { revision: null, sealed: null } })
    .mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: null });
  await drainWhatsApp({ rpc } as never);
  expect(send).not.toHaveBeenCalled();
  expect(rpc.mock.calls[2][0]).toBe("wa_memory_read");
  expect(rpc.mock.calls[3][1].outcome).toBe("dead");
});

it.each(["claim", "process", "checkpoint"])("reports a redacted %s failure without immediately reclaiming the job", async stage => {
  const log = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    const job = {
      id: 1, subject: digest(whatsappConfig()!, "sender", number), binding: null, event_key: "test",
      lease: id, received_at: new Date().toISOString(), phase: "inbox", attempts: 2, payload: "invalid",
    };
    const error = { message: secret + number };
    if (stage === "claim") rpc.mockResolvedValueOnce({ error });
    else rpc.mockResolvedValueOnce({ data: job })
      .mockResolvedValueOnce(stage === "checkpoint" ? { error } : { data: true })
      .mockResolvedValueOnce({ data: null });
    await drainWhatsApp({ rpc } as never);
    expect(log).toHaveBeenLastCalledWith("whatsapp.queue_failed", stage === "claim"
      ? { stage } : { stage, phase: "inbox", attempt: 2 });
    expect(JSON.stringify(log.mock.calls)).not.toContain(number);
    expect(JSON.stringify(log.mock.calls)).not.toContain(secret);
    expect(rpc.mock.calls.filter(([name]) => name === "wa_finish")).toHaveLength(stage === "claim" ? 0 : 1);
    if (stage !== "claim") expect(rpc.mock.calls[1][1].outcome).toBe("retry");
  } finally { log.mockRestore(); }
});

it("does not resend after Meta accepted a message and the database refused the lease", async () => {
  const log = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    const config = whatsappConfig()!;
    const send = vi.fn().mockResolvedValue(Response.json({ messages: [{ id: "sent" }] }));
    vi.stubGlobal("fetch", send);
    rpc.mockResolvedValueOnce({ data: {
      id: 1, subject: digest(config, "sender", number), binding: null, event_key: "e", lease: id,
      received_at: new Date().toISOString(), phase: "outbox", attempts: 1,
      payload: seal(config, "outbox:e", { to: number, text: "Test", private: false }),
    } }).mockResolvedValueOnce({ data: false });
    await drainWhatsApp({ rpc } as never);
    expect(send).toHaveBeenCalledOnce();
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(["wa_claim_job", "wa_finish"]);
    expect(rpc.mock.calls[1][1].outcome).toBe("sent");
    expect(log).toHaveBeenCalledExactlyOnceWith("whatsapp.queue_failed",
      { stage: "checkpoint", phase: "outbox", attempt: 1 });
  } finally { log.mockRestore(); }
});

it("does not start delivery when a reminder expires during its final check", async () => {
  const config = whatsappConfig()!;
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", id);
  vi.stubEnv("ORDILO_AGENT_LOOP", "1");
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", number);
  const now = Date.now();
  const expires = new Date(now + 1000).toISOString();
  const jobs = [{ id: 1, subject: digest(config, "sender", number), binding: id, event_key: "e", lease: id,
    received_at: new Date(now).toISOString(), phase: "outbox", payload: seal(config, "outbox:e",
      { deferred: true, reminder: true, text: "Test", to: number, private: true, expires }) }];
  vi.useFakeTimers();
  try {
    vi.setSystemTime(now);
    rpc.mockImplementation(name => {
      if (name === "wa_claim_reminder") return { data: jobs.shift() };
      if (name === "wa_authority") return { data: { actor: id, family: id, scopes: ["tasks.read"] } };
      if (name === "wa_reminder_deadline") {
        vi.setSystemTime(now + 1001);
        return { data: expires };
      }
      return { data: true };
    });
    await drainWhatsApp({ rpc } as never, true);
    expect(rpc).toHaveBeenCalledWith("wa_reminder_deadline", { job: 1, claim: id });
    expect(rpc).toHaveBeenCalledWith("wa_finish", expect.objectContaining({ outcome: "dead" }));
    expect(send).not.toHaveBeenCalled();
  } finally { vi.useRealTimers(); }
});

it("wakes the sender immediately after checkpointing a delayed confirmation", async () => {
  const config = whatsappConfig()!;
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ messages: [{ id: "ack" }] })));
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", id);
  vi.stubEnv("ORDILO_AGENT_LOOP", "1");
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", number);
  const jobs = [{ id: 1, subject: digest(config, "sender", number), binding: id, event_key: "e", lease: id,
    received_at: new Date().toISOString(), phase: "outbox", payload: seal(config, "outbox:e",
      { deferred: true, reminder: true, text: "Test", to: number, private: true }) }];
  rpc.mockImplementation(name => {
    if (name === "wa_claim_job" || name === "wa_claim_reminder") return { data: jobs.shift() };
    if (name === "wa_authority") return { data: { actor: id, family: id, scopes: ["tasks.read"] } };
    if (name === "wa_reminder_deadline") return { data: new Date(Date.now() + 5000).toISOString() };
    return { data: true };
  });
  await drainWhatsApp({ rpc } as never);
  expect(rpc.mock.calls.map(([name]) => name).slice(-4)).toEqual([
    "wa_finish", "wa_release_reminders", "wa_claim_reminder", "wa_claim_job",
  ]);
});

it("reads the clock for that wake only after the checkpoint", async () => {
  const start = Date.now();
  vi.useFakeTimers({ now: start, toFake: ["Date"] });
  const config = whatsappConfig()!;
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", id);
  vi.stubEnv("ORDILO_AGENT_LOOP", "1");
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", number);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ messages: [{ id: "ack" }] })));
  const jobs = [{ id: 1, subject: digest(config, "sender", number), binding: id, event_key: "e", lease: id,
    received_at: new Date().toISOString(), phase: "outbox", payload: seal(config, "outbox:e",
      { deferred: true, reminder: true, text: "Test", to: number, private: true }) }];
  rpc.mockImplementation(name => {
    if (name === "wa_claim_job" || name === "wa_claim_reminder") return { data: jobs.shift() };
    if (name === "wa_authority") return { data: { actor: id, family: id, scopes: ["tasks.read"] } };
    if (name === "wa_reminder_deadline") return { data: new Date(start + 30100).toISOString() };
    if (name === "wa_finish") vi.setSystemTime(start + 200);
    return { data: true };
  });
  await drainWhatsApp({ rpc } as never);
  expect(rpc).toHaveBeenCalledWith("wa_release_reminders", {});
  vi.useRealTimers();
});

it.each([
  ["unchanged shared content with a separate context revision", "shared", true],
  ["changed content despite unchanged context", "changed", false],
  ["replaced personal preferences", "personal", false],
  ["missing shared revision", "missing", false],
  ["first turn initialized by this exact learning job", "initial", true],
  ["different initial ciphertext", "other", false],
  ["manual reset after initialization", "reset", false],
] as const)("checks the correct memory snapshot for %s", async (_, scenario, allowed) => {
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  const config = whatsappConfig()!;
  const send = vi.fn().mockResolvedValue(Response.json({ messages: [{ id: "sent" }] }));
  vi.stubGlobal("fetch", send);
  const old = crypto.randomUUID();
  const first = ["initial", "other", "reset"].includes(scenario);
  const row = {
    revision: id, context_revision: scenario === "reset" ? old : null,
    sealed: scenario === "other" ? "unrelated" : "initial",
    family_revision: scenario === "missing" ? undefined : id,
    family_context_revision: old,
  };
  const expected = first
    ? { initialMemoryDigest: digest(config, "initial-memory", "initial") }
    : { memoryRevision: scenario === "personal" ? old : id, familyMemoryRevision: scenario === "changed" ? old : id };
  rpc.mockResolvedValueOnce({ data: {
    id: 1, subject: digest(config, "sender", number), binding: id, event_key: "e", lease: id,
    received_at: new Date().toISOString(), phase: "outbox",
    payload: seal(config, "outbox:e", { to: number, text: secret, private: true, conversational: true, ...expected }),
  } }).mockResolvedValueOnce({ data: { actor: id, family: id, scopes: ["tasks.read"] } })
    .mockResolvedValueOnce({ data: row }).mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: null });
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  try {
    await drainWhatsApp({ rpc } as never);
    expect(send).toHaveBeenCalledTimes(allowed ? 1 : 0);
    expect(rpc.mock.calls[3][1].outcome).toBe(allowed ? "sent" : "dead");
    if (!allowed) expect(log).toHaveBeenCalledWith("whatsapp.reply_dropped", {
      reason: first || scenario === "personal" ? "personal_revision" : "family_revision", phase: "outbox",
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain(secret);
    expect(JSON.stringify(log.mock.calls)).not.toContain(number);
  } finally { log.mockRestore(); }
});

it("checks for waiting questions immediately after completing learning", async () => {
  const learning = await import("@/lib/whatsapp/learning");
  const learn = vi.spyOn(learning, "runLearning").mockResolvedValueOnce(true).mockResolvedValue(undefined);
  try {
    rpc.mockResolvedValue({ data: null });
    await drainWhatsApp({ rpc } as never);
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(["wa_claim_job", "wa_claim_job"]);
  } finally { learn.mockRestore(); }
});

it.each([null,id])("isolates Mia's week from real family data, binding=%s",async binding=>{
  const {greeting}=await import("@/lib/whatsapp/week");
  const config=whatsappConfig()!;
  const send=vi.fn().mockResolvedValue(Response.json({messages:[{id:"sent"}]}));
  vi.stubGlobal("fetch",send);
  const common={id:1,subject:digest(config,"sender",number),binding,event_key:"e",lease:id,received_at:new Date().toISOString()};
  const queue=[{...common,phase:"inbox",payload:seal(config,"inbox:e",{command:"text",text:greeting,to:number})}];
  rpc.mockImplementation((name,args)=>{
    if(name==="wa_claim_job")return {data:queue.shift()};
    if(name==="wa_authority")return {data:binding?{actor:id,family:id,scopes:["tasks.read"]}:null};
    if(args.outcome==="outbox")queue.push({...common,phase:"outbox",payload:args.content});
    return {data:true};
  });
  await drainWhatsApp({rpc} as never);
  expect(send).toHaveBeenCalledOnce();
  expect(JSON.parse(send.mock.calls[0][1].body).interactive.body.text).toContain("Mia und ihre Familie");
  expect(rpc.mock.calls.map(([name])=>name)).not.toContain("wa_memory_read");
});

it("only advances a matching partner ticket through signed delivery callbacks", async () => {
  const config = whatsappConfig()!;
  const ticket = "d".repeat(64);
  async function send(status: string, phoneId = config.phoneId, valid = true) {
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{
      field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: phoneId },
        statuses: [{ status, recipient_id: number, id: "wamid.example", biz_opaque_callback_data: ticket }] },
    }] }] });
    const signature = createHmac("sha256", secret).update(valid ? body : body + " ").digest("hex");
    return POST(new Request(origin, { method: "POST", body, headers: { "x-hub-signature-256": "sha256=" + signature } }));
  }
  expect((await send("delivered", "123", false)).status).toBe(403);
  await send("delivered", "wrong");
  await send("sent");
  expect(rpc).not.toHaveBeenCalled();
  await send("delivered");
  expect(rpc).toHaveBeenCalledExactlyOnceWith("wa_partner_receipt", {
    ticket_key: ticket, recipient: digest(config, "sender", number), sent: digest(config, "sent", "wamid.example"), delivered: true,
  });
  await send("failed");
  expect(rpc.mock.calls.at(-1)?.[1].delivered).toBe(false);
  expect(after).not.toHaveBeenCalled();
});

it.each([200, 429])("measures the receipt with status %i without identifiers", async status => {
  const config = whatsappConfig()!;
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", id);
  vi.stubEnv("ORDILO_AGENT_LOOP", "1");
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", number);
  const event = digest(config, "inbound", "incoming-id");
  const common = { id: 1, subject: digest(config, "sender", number), binding: id, event_key: event,
    lease: id, received_at: new Date(Date.now() - 150000).toISOString(), queued_at: new Date(Date.now() - 1500).toISOString(), attempts: 1 };
  const jobs = [{ ...common, phase: "inbox", payload: seal(config, "inbox:" + event, {
    command: "text", text: "Hilfe", to: number, messageId: "incoming-id",
  }) }];
  rpc.mockImplementation((name, args) => {
    if (name === "wa_claim_job") return { data: jobs.shift() };
    if (name === "wa_authority") return { data: { actor: id, family: id, scopes: ["tasks.read"] } };
    if (args.outcome === "outbox") jobs.push({ ...common, phase: "outbox", payload: args.content });
    return { data: name === "wa_finish" ? true : null };
  });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({}, { status }))
    .mockResolvedValueOnce(Response.json({ messages: [{ id: "sent-id" }] })));
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  try {
    await drainWhatsApp({ rpc } as never);
    expect(log).toHaveBeenCalledWith("whatsapp.ack", { status, queueToAckMs: status === 200 ? expect.any(Number) : undefined });
    if (status === 200) {
      const sample = log.mock.calls.find(([name]) => name === "whatsapp.ack")?.[1];
      expect(sample.queueToAckMs).toBeGreaterThanOrEqual(1500);
      expect(sample.queueToAckMs).toBeLessThan(60000);
    }
    expect(rpc).toHaveBeenCalledWith("wa_finish", expect.objectContaining({ outcome: "sent" }));
    for (const value of [id, number, event, "incoming-id", "sent-id", "Hilfe"])
      expect(JSON.stringify(log.mock.calls)).not.toContain(value);
  } finally { log.mockRestore(); }
});

it.each([
  ["request confirmation", "retry", { error: {} }], ["request confirmation", "dead", { data: null }],
  ["activity history", "retry", { error: {} }], ["activity history", "dead", { data: null }],
])("ends a %s with %s after the consent check", async (kind, outcome, consent) => {
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", id);
  vi.stubEnv("ORDILO_AGENT_LOOP", "1");
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", number);
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  const content = seal(whatsappConfig()!, "outbox:e", { to: number, private: true, text: "Gespeichert.",
    ...(kind === "activity history"
      ? { activityRead: true, personalLookup: true, expires: new Date(Date.now() + 60000).toISOString() }
      : { partnerNotice: { ticket: "d".repeat(64), name: "Ben" } }) });
  const jobs = [{ id: 1, subject: digest(whatsappConfig()!, "sender", number), binding: id, event_key: "e", lease: id,
    phase: "outbox", payload: content, received_at: new Date().toISOString(), attempts: 1 }];
  rpc.mockImplementation(name => name === "wa_claim_job" ? { data: jobs.shift() }
    : name === "wa_authority" ? { data: { actor: id, family: id, scopes: ["tasks.read"] } }
    : name === "wa_memory_read" ? consent : { data: true });
  await drainWhatsApp({ rpc } as never);
  expect(rpc.mock.calls.find(([name]) => name === "wa_finish")?.[1].outcome).toBe(outcome);
  expect(send).not.toHaveBeenCalled();
});

it.each(["accepted", "uncertain"])("retries only the %s delivery checkpoint after a database outage", async mode => {
  const config = whatsappConfig()!;
  const send = vi.fn();
  if (mode === "accepted") send.mockResolvedValue(Response.json({ messages: [{ id: "sent" }] }));
  else send.mockRejectedValue(new DOMException("timeout", "TimeoutError"));
  vi.stubGlobal("fetch", send);
  rpc.mockResolvedValueOnce({ data: {
    id: 1, subject: digest(config, "sender", number), binding: null, event_key: "e", lease: id,
    received_at: new Date().toISOString(), phase: "outbox", attempts: 1,
    payload: seal(config, "outbox:e", { to: number, text: "Test", private: false }),
  } }).mockResolvedValueOnce({ error: { message: "offline" } })
    .mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: null });
  await drainWhatsApp({ rpc } as never);
  expect(send).toHaveBeenCalledOnce();
  const checkpoints = rpc.mock.calls.filter(([name]) => name === "wa_finish");
  expect(checkpoints).toHaveLength(2);
  expect(checkpoints[0]).toEqual(checkpoints[1]);
  expect(checkpoints[0][1]).toMatchObject({ claim: id, outcome: mode === "accepted" ? "sent" : "dead" });
});

it("releases a ready answer only after the pending file acknowledgement has been delivered", async () => {
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", id);
  vi.stubEnv("ORDILO_AGENT_LOOP", "1");
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", number);
  const config = whatsappConfig()!;
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ messages: [{ id: "ack" }] })));
  const jobs = [{ id: 1, subject: digest(config, "sender", number), binding: id, event_key: "e", lease: id,
    received_at: new Date().toISOString(), phase: "outbox", payload: seal(config, "outbox:e",
      { deferred: true, fileWork: "release", statusFile: id, text: "Warte", to: number, private: true }) }];
  rpc.mockImplementation(name => {
    if (name === "wa_claim_job") return { data: jobs.shift() };
    if (name === "wa_authority") return { data: { actor: id, family: id, scopes: ["tasks.read"] } };
    return { data: true };
  });
  await drainWhatsApp({ rpc } as never);
  expect(rpc.mock.calls.map(([name]) => name).slice(-3)).toEqual(["wa_finish", "wa_release_files", "wa_claim_job"]);
});
