// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { digest, seal } from "../config";
import { storeContext } from "../context";
import { daycarePreview, decideDaycare } from "../daycare";
import { familyMemoryCipherConfig, familyMemoryKey } from "../memory";
import { decideRequest, previewRequest } from "../spoken-request";
import { drainPartnerNotices, deliveryKey, statusText, buttonDecision } from "../partner";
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
const contact = { name: "Sonnenhaus", id: randomUUID(), email: "kita@example.org" };
const from = { member: randomUUID(), actor: auth.actor };
const to = { member: randomUUID(), actor: randomUUID() };
const request = { id: "0123abcd", from, to, created: job.received_at, text: "Mia am Freitag abholen" };
const memory: Memory = { version: 1, notes: [], requests: [request] };
const binding = randomUUID();
const phone = "491111111111";
const schedule = { binding, actor_id: to.actor, family_id: auth.family, updated_at: job.received_at, subject_digest: digest(config, "sender", phone), grants: ["tasks.read"],
  sealed_recipient: sealRecipient(config, binding, phone), quiet_start: "00:00", quiet_end: "00:00",
  timezone: "Europe/Berlin", last_inbound_at: job.received_at, family_sealed: "cipher" };

function fixture() {
  const members = [child, { id: from.member, name: "Anna", linked_user_id: from.actor },
    { id: to.member, name: "Ben", linked_user_id: to.actor }];
  const ticket = deliveryKey(config, request);
  const patches: Record<string, unknown>[] = [];
  const state = { saves: 0, email: "anna@example.org", confirmed: true, role: "Tochter", won: true, patches, ticket, contacts: [contact], row: { ...schedule }, consent: true, source: job.event_key, sealed: "" };
  state.row.family_sealed = seal(familyMemoryCipherConfig(config), familyMemoryKey(auth.family), memory);
  const db = {
    auth: { admin: { getUserById: () => ({ data: { user: { id: auth.actor, email: state.email, email_confirmed_at: state.confirmed ? job.received_at : null } } }) } },
    from(table: string) {
      return {
        select() { return this; }, eq() { return this; }, in() { return this; }, order() { return this; },
        lte() { return this; }, gt() { return this; }, or() { return this; },
        update(patch: Record<string, unknown>) { patches.push(patch); return this; },
        limit: () => ({ data: table === "contacts" ? state.contacts : table === "family_members" ? members :
          table === "family_member_relations" ? [{ member_id: child.id, related_member_id: from.member, role: state.role }] :
          table === "wa_partner_outbox" ? [{ ticket: state.ticket, origin: job.binding, destination: binding,
            state: "waiting", report: false, created_at: job.received_at }] : [] }),
        maybeSingle: () => ({ data: state.row }),
      };
    },
    rpc(name: string) {
      if (name === "wa_partner_save") { state.saves++; return { data: true }; }
      if (name === "wa_partner_claim") return { data: state.won };
      return { data: name === "wa_agent_context" ? { source: state.source, sealed: state.sealed }
        : state.consent ? { revision: null, family_revision: null, sealed: null, family_sealed: null } : null };
    },
  } as unknown as Parameters<typeof decideDaycare>[0];
  return { db, state };
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); vi.useRealTimers(); });

it("sends a request only for the committed state, to the linked recipient with binding-specific decisions", async () => {
  const { db, state } = fixture();
  const send = vi.mocked(deliverWhatsAppMessage).mockResolvedValue({ ok: true, sentDigest: "sent" });
  state.ticket = "withdrawn";
  await drainPartnerNotices(db, config);
  state.ticket = deliveryKey(config, request);
  state.won = false;
  await drainPartnerNotices(db, config);
  state.won = true;
  state.row.last_inbound_at = new Date(Date.now() - 86400000).toISOString();
  vi.stubEnv("WHATSAPP_TEMPLATE_FAMILY_REQUEST", "");
  await drainPartnerNotices(db, config);
  expect(send).not.toHaveBeenCalled();
  state.row.last_inbound_at = job.received_at;
  await drainPartnerNotices(db, config);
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
  const question = await daycarePreview(db, config, job, auth, msg, input);
  expect(question.text).toContain("Geht Mia");
  expect(question.text).not.toContain("Guten Tag");
  state.sealed = storeContext(config, job.binding, job.event_key, auth, question.refs!);
  const yes = { command: "button" as const, to: msg.to, context: "sent", text: "", button: question.buttons![0].id };
  const preview = await decideDaycare(db, config, job, auth, yes);
  expect(preview.text).toContain("Anna");
  expect(preview.text).toContain(state.email);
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
  state.email = "other@example.org";
  await decideDaycare(db, config, job, auth, click);
  state.email = "anna@example.org";
  state.role = "Oma";
  await decideDaycare(db, config, job, auth, click);
  state.role = "Tochter";
  expect(fetcher).not.toHaveBeenCalled();
  for (let i = 0; i < 2; i++) await decideDaycare(db, config, job, auth, click);
  const payload = JSON.parse(fetcher.mock.calls[0][1].body);
  expect(payload.to).toBe(contact.email);
  expect(payload.reply_to).toBe("anna@example.org");
  expect(preview.text).toContain(payload.text);
  const keys = fetcher.mock.calls.map(([,init]) => init.headers["Idempotency-Key"]);
  expect(keys[0]).toBeTruthy();
  expect(keys[0]).toBe(keys[1]);
});

it("waits at 20:30 Berlin and rechecks the current request at 08:00", async () => {
  const { db, state } = fixture();
  vi.useFakeTimers().setSystemTime(new Date("2026-03-28T19:30:00Z"));
  state.row.last_inbound_at = new Date().toISOString();
  state.row.quiet_start = "20:00";
  state.row.quiet_end = "08:00";
  const send = vi.mocked(deliverWhatsAppMessage).mockResolvedValue({ ok: true, sentDigest: "meta" });
  await drainPartnerNotices(db, config);
  expect(state.patches.at(-1)).toHaveProperty("due");
  expect(send).not.toHaveBeenCalled();
  vi.setSystemTime(new Date("2026-03-29T06:00:00Z"));
  await drainPartnerNotices(db, config);
  expect(send).toHaveBeenCalledTimes(1);
  expect(state.patches.at(-1)).toMatchObject({ state: "accepted" });
  expect(statusText({ state: "accepted", template: false }, "Ben")).toContain("noch nicht bestätigt");
  expect(statusText({ state: "delivered", template: true }, "Ben")).toContain("nur den Hinweis");
  expect(statusText({ state: "delivered", template: false }, "Ben")).toContain("an Ben zugestellt");
  expect(statusText({ state: "failed", template: false }, "Ben")).toContain("nicht erreichen");
});

it("requires an actual parent link, confirmed account email and positive attendance even for a voice note", async () => {
  const { db, state } = fixture();
  const msg = { command: "text" as const, to: config.number, text: "Mia ist krank" };
  const prepare = () => daycarePreview(db, config, job, auth, msg, { child: "Mia", day: null }, true);
  state.role = "Oma";
  expect((await prepare()).buttons).toBeUndefined();
  state.role = "Kind";
  state.confirmed = false;
  expect((await prepare()).buttons).toBeUndefined();
  state.confirmed = true;
  const question = await prepare();
  expect(question.buttons?.[0].title).toBe("Ja, stimmt");
  state.sealed = storeContext(config, job.binding, job.event_key, auth, question.refs!);
  const decline = await decideDaycare(db, config, job, auth, {
    command: "button", text: "", to: config.number, context: "sent", button: question.buttons![1].id,
  });
  expect(decline.buttons).toBeUndefined();
  expect(decline.text).not.toContain("Guten Tag");
});

it("checks a transcribed recipient and only queues the request after a signed yes", async () => {
  const { db, state } = fixture();
  const msg = { command: "text" as const, to: config.number, text: "Frag Ben, ob er Mia abholt" };
  const unknown = await previewRequest(db, config, job, auth, msg, "Benny", "ob er Mia abholt");
  expect(unknown.buttons).toBeUndefined();
  const preview = await previewRequest(db, config, job, auth, msg, "Ben", "ob er Mia abholt");
  state.sealed = storeContext(config, job.binding, job.event_key, auth, preview.refs!);
  const click = { command: "button" as const, to: config.number, text: "", context: "sent", button: preview.buttons![0].id };
  expect(state.saves).toBe(0);
  expect(await decideRequest(db, config, job, auth, click)).toBeNull();
  expect(state.saves).toBe(1);
});

it("never sends a voice request on a forwarded, forged or stale confirmation", async () => {
  const { db, state } = fixture();
  const preview = await previewRequest(db, config, job, auth, { command: "text", to: config.number, text: "Frag Ben" },
    "Ben", "ob er Mia abholt");
  expect(preview.text).toContain("Ben");
  expect(preview.text).toContain("ob er Mia abholt");
  state.sealed = storeContext(config, job.binding, job.event_key, auth, preview.refs!);
  const click = { command: "button" as const, to: config.number, text: "", context: "sent", button: preview.buttons![0].id };
  expect((await decideRequest(db, config, job, auth, { ...click, forwarded: true }))?.text).toContain("niemanden");
  expect((await decideRequest(db, config, job, auth, { ...click, button: click.button+"x" }))?.text).toContain("niemanden");
  state.role = "Sohn";
  expect((await decideRequest(db, config, job, auth, click))?.text).toContain("niemanden");
  state.role = "Tochter";
  state.consent = false;
  expect((await decideRequest(db, config, job, auth, click))?.text).toContain("niemanden");
  state.consent = true;
  expect((await decideRequest(db, config, job, auth, {...click,button:preview.buttons![1].id}))?.text).toContain("Verworfen");
  expect(state.saves).toBe(0);
  state.source = randomUUID();
  expect((await decideRequest(db, config, job, auth, click))?.text).toContain("niemanden");
  expect(deliverWhatsAppMessage).not.toHaveBeenCalled();
});

it("offers opt-in at pairing without overwriting a newer preference", async () => {
  const { pairingChoice, answerChoice } = await import("../nudge-choice");
  const offer = pairingChoice(config, job.binding, phone, "Verbinden");
  expect(offer.text).toContain("Ohne Zustimmung bleibt es aus");
  const click = { command: "button" as const, to: phone, text: "", context: "sent", button: offer.buttons![0].id };
  const maybeSingle = vi.fn().mockResolvedValueOnce({ data: { binding: job.binding } }).mockResolvedValue({ data: null });
  const upsert = vi.fn(() => ({ select: () => ({ maybeSingle }) }));
  const db = { from: () => ({ upsert }), rpc: () => ({ data: {} }) } as unknown as Parameters<typeof answerChoice>[0];
  await answerChoice(db, config, job, { ...click, forwarded: true });
  await answerChoice(db, config, { ...job, binding: randomUUID() }, click);
  expect(upsert).not.toHaveBeenCalled();
  expect((await answerChoice(db, config, job, click)).text).toContain("sind an");
  expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ binding: job.binding, nudges_enabled: true }),
    { onConflict: "binding", ignoreDuplicates: true });
  expect((await answerChoice(db, config, job, click)).text).toContain("nicht mehr aktiv");
});
