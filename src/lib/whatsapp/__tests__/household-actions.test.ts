// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { digest } from "../config";
import { storeContext } from "../context";
import { daycarePreview, decideDaycare } from "../daycare";
import { notifyPartner, buttonDecision } from "../partner";
import { sealRecipient } from "../proactive";
import { deliverWhatsAppMessage } from "../worker";
import type { Memory } from "@/lib/agent/memory";

vi.mock("../worker", () => ({ deliverWhatsAppMessage: vi.fn() }));

const config = { phoneId: "123", number: "49123456789", version: "v27.0",
  access: "", verify: "", secret: "", key: randomBytes(32).toString("hex") };
const job = { id: 1, lease: randomUUID(), binding: randomUUID(), event_key: randomUUID(),
  received_at: new Date().toISOString() };
const auth = { family: randomUUID(), actor: randomUUID(), scopes: ["tasks.read", "tasks.propose"] };
const child = { id: randomUUID(), name: "Mia", linked_user_id: null };
const contact = { id: randomUUID(), email: "kita@example.org" };
const from = { member: randomUUID(), actor: auth.actor };
const to = { member: randomUUID(), actor: randomUUID() };
const request = { id: "0123abcd", from, to, created: job.received_at, text: "Mia am Freitag abholen" };
const memory: Memory = { version: 1, notes: [], requests: [request] };
const binding = randomUUID();
const phone = "491111111111";
const schedule = { binding, subject_digest: digest(config, "sender", phone), grants: ["tasks.read"],
  sealed_recipient: sealRecipient(config, binding, phone), quiet_start: "00:00", quiet_end: "00:00",
  timezone: "Europe/Berlin", last_inbound_at: job.received_at, family_sealed: "cipher" };

function fixture() {
  const members = [child, { id: from.member, name: "Anna", linked_user_id: from.actor },
    { id: to.member, name: "Ben", linked_user_id: to.actor }];
  const state = { contacts: [contact], row: { ...schedule }, consent: true, source: job.event_key, sealed: "" };
  const db = {
    from(table: string) {
      return {
        select() { return this; }, eq() { return this; }, in() { return this; }, order() { return this; },
        limit: () => ({ data: table === "contacts" ? state.contacts : table === "family_members" ? members : [] }),
        maybeSingle: () => ({ data: state.row }),
      };
    },
    rpc(name: string) {
      return { data: name === "wa_agent_context" ? { source: state.source, sealed: state.sealed }
        : state.consent ? { revision: null } : null };
    },
  } as unknown as Parameters<typeof decideDaycare>[0];
  return { db, state };
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("sends a request only for the committed state, to the linked recipient with binding-specific decisions", async () => {
  const { db, state } = fixture();
  const send = vi.mocked(deliverWhatsAppMessage).mockResolvedValue({ ok: true, sentDigest: "sent" });
  await notifyPartner(db, config, auth.family, request, "old");
  state.row.last_inbound_at = new Date(Date.now() - 86400000).toISOString();
  vi.stubEnv("WHATSAPP_TEMPLATE_FAMILY_REQUEST", "");
  await notifyPartner(db, config, auth.family, request, "cipher");
  expect(send).not.toHaveBeenCalled();
  state.row.last_inbound_at = job.received_at;
  await notifyPartner(db, config, auth.family, request, "cipher");
  expect(send).toHaveBeenCalledTimes(1);
  const [, recipient, reply] = send.mock.calls[0];
  expect(recipient).toBe(phone);
  expect(reply.text).toContain("Anna");
  expect(reply.buttons?.map(b => b.title)).toEqual(["Ja, mache ich", "Geht nicht"]);
  for (const [i, button] of reply.buttons!.entries()) {
    expect(buttonDecision(config, binding, memory, to.actor, button.id)?.op).toBe(i ? "ablehnen" : "übernehmen");
    expect(buttonDecision(config, randomUUID(), memory, to.actor, button.id)).toBeUndefined();
    expect(buttonDecision(config, binding, memory, from.actor, button.id)).toBeUndefined();
    expect(buttonDecision(config, binding, memory, to.actor, button.id + "x")).toBeUndefined();
    expect(buttonDecision(config, binding, { ...memory, requests: [{ ...request, answer: "accepted" }] },
      to.actor, button.id)).toBeUndefined();
  }
});

it("requires the latest authenticated preview, the unchanged confirmed address, consent and an explicit send tap", async () => {
  vi.stubEnv("RESEND_API_KEY", "fixture");
  vi.stubEnv("DIGEST_FROM_EMAIL", "ordilo@example.org");
  const fetcher = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", fetcher);
  const { db, state } = fixture();
  const input = { child: "Mia", day: null };
  const msg = { command: "text" as const, to: config.number, text: "Mia ist krank", messageId: "message" };
  state.contacts = [contact, contact];
  expect((await daycarePreview(db, config, job, auth, msg, input)).buttons).toBeUndefined();
  state.contacts = [contact];
  const preview = await daycarePreview(db, config, job, auth, msg, input);
  expect(preview.text).toContain(contact.email);
  expect(preview.text).not.toContain("krank");
  state.sealed = storeContext(config, job.binding, job.event_key, auth, preview.refs!);
  const click = { command: "button" as const, to: msg.to, context: "sent", text: "", button: preview.buttons![0].id };
  await decideDaycare(db, config, job, auth, { ...click, forwarded: true });
  await decideDaycare(db, config, job, auth, { ...click, button: click.button + "x" });
  await decideDaycare(db, config, job, auth, { ...click, button: preview.buttons![1].id });
  await decideDaycare(db, config, job, { ...auth, actor: randomUUID() }, click);
  state.consent = false;
  await decideDaycare(db, config, job, auth, click);
  state.consent = true;
  state.contacts = [{ ...contact, email: "other@example.org" }];
  await decideDaycare(db, config, job, auth, click);
  state.contacts = [contact];
  expect(fetcher).not.toHaveBeenCalled();
  for (let i = 0; i < 2; i++) await decideDaycare(db, config, job, auth, click);
  const payload = JSON.parse(fetcher.mock.calls[0][1].body);
  expect(payload.to).toBe(contact.email);
  expect(preview.text).toContain(payload.text);
  const keys = fetcher.mock.calls.map(([,init]) => init.headers["Idempotency-Key"]);
  expect(keys[0]).toBeTruthy();
  expect(keys[0]).toBe(keys[1]);
});
