// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { digest, seal } from "../config";
import { storeContext } from "../context";
import { daycarePreview, decideDaycare } from "../daycare";
import { familyMemoryCipherConfig, familyMemoryKey, memoryStore } from "../memory";
import { decideRequest, previewRequest } from "../spoken-request";
import { drainPartnerNotices, deliveryKey, deliveryStatus, statusText, buttonDecision, removeButton } from "../partner";
import { sealRecipient } from "../proactive-schedule";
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
  const outbox = { origin: job.binding, destination: binding, template: false,
    state: "waiting", report: false, created_at: job.received_at };
  const own = { nudges_enabled: true };
  const state = { filters: [] as string[], guards: [] as [string, unknown][], outbox, own, hidden: false, claimError: false,
    latest: null as { state: string; template: boolean } | null, revision: null as string | null,
    saves: 0, email: "anna@example.org", confirmed: true, role: "Tochter", won: true, patches, ticket, contacts: [contact], row: { ...schedule }, consent: true, source: job.event_key, sealed: "" };
  state.row.family_sealed = seal(familyMemoryCipherConfig(config), familyMemoryKey(auth.family), memory);
  const db = {
    auth: { admin: { getUserById: () => ({ data: { user: { id: auth.actor, email: state.email, email_confirmed_at: state.confirmed ? job.received_at : null } } }) } },
    from(table: string) {
      return {
        select() { return this; }, in() { return this; }, order() { return this; }, lte() { return this; },
        eq(column: string, value: unknown) { state.guards.push([column, value]); return this; },
        gt(column: string, value: string) { state.filters.push(column + ">" + value); return this; },
        or(filter: string) { state.filters.push(filter); return this; },
        update(patch: Record<string, unknown>) { patches.push(patch); state.guards = []; return this; },
        limit: () => ({ data: table === "contacts" ? state.contacts : table === "family_members" ? members :
          table === "family_member_relations" ? [{ member_id: child.id, related_member_id: from.member, role: state.role }] :
          table === "wa_partner_outbox" ? [{ ticket: state.ticket, ...state.outbox }] : [] }),
        maybeSingle: () => ({ data: table === "wa_partner_outbox" ? state.latest
          : table === "wa_proactive_schedules" ? state.own : state.hidden ? null : state.row }),
      };
    },
    rpc(name: string) {
      if (name === "wa_partner_save") { state.saves++; return { data: true }; }
      if (name === "wa_partner_claim") return state.claimError ? { error: {} } : { data: state.won };
      return { data: name === "wa_agent_context" ? { source: state.source, sealed: state.sealed }
        : state.consent ? { revision: state.revision, family_revision: null, sealed: null, family_sealed: null } : null };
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
  expect(statusText({ state: "waiting", template: false }, "Ben"))
    .toBe("Ich schicke die Nachricht noch. In der Ruhezeit warte ich bis danach.");
  expect(statusText(null, "Ben")).toBe("Ich weiß nicht, ob Ben die Nachricht bekommen hat. Bitte frag direkt nach.");
});

it("keeps the confirmation provisional while the outcome is unclear", async () => {
  const read = (state: string | null) => deliveryStatus({
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: () => ({ data: state ? { state } : null }) }) }) }) }),
  } as unknown as Parameters<typeof deliveryStatus>[0], "t".repeat(64), "origin", "Ben");
  const provisional = "Ich bin noch nicht sicher, ob die Nachricht bei Ben angekommen ist. Ich sage dir Bescheid, sobald ich mehr weiß.";
  expect(await read("sending")).toBe(provisional);
  expect(await read("unknown")).toBe(provisional);
  expect(await read("accepted")).toContain("noch nicht bestätigt");
  expect(await read(null)).toContain("Ich weiß nicht");
});

const spokenWords = { ...request, text: "ob er morgen Mia abholt" };
const store = (state: ReturnType<typeof fixture>["state"], next: typeof request) => {
  state.ticket = deliveryKey(config, next);
  state.row.family_sealed = seal(familyMemoryCipherConfig(config), familyMemoryKey(auth.family), { ...memory, requests: [next] });
};
const forSender = (state: ReturnType<typeof fixture>["state"]) => Object.assign(state.row, {
  binding: job.binding, actor_id: from.actor, sealed_recipient: sealRecipient(config, job.binding, phone) });

it("dates a request once its relative words cross midnight, in the local time of the person reading it", async () => {
  const { db, state } = fixture();
  const created = "2026-12-28T19:30:00.000Z";
  const asked = { ...spokenWords, created };
  store(state, asked);
  state.outbox.created_at = created;
  state.row.last_inbound_at = created;
  const send = vi.mocked(deliverWhatsAppMessage).mockResolvedValue({ ok: true, sentDigest: "meta" });
  const drain = async (at: string) => {
    vi.useFakeTimers().setSystemTime(new Date(at));
    await drainPartnerNotices(db, config);
    return send.mock.calls.at(-1)?.[2].text;
  };
  const words = "„ob er morgen Mia abholt“";
  expect(await drain("2026-12-28T19:31:00Z")).toBe("Anna fragt dich\n" + words + "\nKannst du das übernehmen?");
  const late = "Anna hat dich am Montag, 28.12., gefragt\n" + words + "\nKannst du das übernehmen?";
  expect(await drain("2026-12-28T23:01:00Z")).toBe(late);
  expect(await drain("2026-12-29T07:00:00Z")).toBe(late);
  state.row.timezone = "America/New_York";
  expect(await drain("2026-12-28T23:01:00Z")).toContain("Anna fragt dich\n");
  state.row.timezone = "Europe/Berlin";

  forSender(state);
  state.outbox.report = true;
  state.outbox.state = "failed";
  state.latest = { state: "failed", template: false };
  expect(await drain("2026-12-29T07:00:00Z")).toBe(
    "Ich konnte Ben über WhatsApp nicht erreichen. Bitte frag direkt nach.\nFrage vom Montag, 28.12.\n" + words);
  store(state, { ...asked, answer: "accepted", answered: "2026-12-29T07:00:00.000Z" } as typeof request);
  Object.assign(state.outbox, { report: false, state: "waiting", origin: binding, destination: job.binding });
  expect(await drain("2026-12-29T07:01:00Z")).toBe("Ben hat zugesagt.\nFrage vom Montag, 28.12.\n" + words);
});

it("shows the asking day in the list of requests and in the question below it", async () => {
  const { db, state } = fixture();
  vi.useFakeTimers().setSystemTime(new Date("2026-12-29T07:00:00Z"));
  const older = { ...spokenWords, created: "2026-12-28T19:30:00.000Z" };
  store(state, older);
  const read = vi.spyOn(db, "rpc").mockImplementation(() => ({ data: { revision: null, family_revision: null, sealed: null,
    family_sealed: seal(familyMemoryCipherConfig(config), familyMemoryKey(auth.family), { ...memory, requests: [
      older, { ...older, id: "0123abce", from: to, to: from }] }) } }) as never);
  const list = await memoryStore(db, config, job, auth).handle({ kind: "familyRequest", action: "list" }, phone);
  expect(list?.text).toContain("An Ben · Montag, 28.12. · offen");
  expect(list?.text).toContain("Von Ben · Montag, 28.12. · offen");
  expect(list?.text).toContain("Ben hat dich am Montag, 28.12., gefragt. Kannst du „ob er morgen Mia abholt“ übernehmen?");
  read.mockRestore();
});

it("never resends after an unclear send and tells the sender once a receipt had time to arrive", async () => {
  const { db, state } = fixture();
  vi.useFakeTimers().setSystemTime(new Date("2026-12-28T10:00:00Z"));
  Object.assign(state.row, { last_inbound_at: "2026-12-28T09:00:00Z" });
  store(state, { ...request, created: "2026-12-28T09:59:00.000Z" });
  const send = vi.mocked(deliverWhatsAppMessage).mockResolvedValue({ ok: false, outsideWindow: false, uncertain: true });
  await drainPartnerNotices(db, config);
  expect(send).toHaveBeenCalledTimes(1);
  expect(state.patches).toEqual([{ state: "unknown", report: true, due: "2026-12-28T10:10:00.000Z" }]);
  expect(state.guards).toContainEqual(["state", "sending"]);
  // A request leaves within 24 hours. Only its report may follow for another day.
  expect(state.filters).toEqual(["created_at>2026-12-26T10:00:00.000Z",
    'and(state.eq.waiting,created_at.gt."2026-12-27T10:00:00.000Z"),report.eq.true']);

  forSender(state);
  Object.assign(state.outbox, { state: "unknown", report: true });
  state.latest = { state: "unknown", template: false };
  const claim = vi.spyOn(db, "rpc");
  await drainPartnerNotices(db, config);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1][2]).toEqual({ private: true,
    text: "Ich weiß nicht, ob Ben die Nachricht bekommen hat. Bitte frag direkt nach.\n„Mia am Freitag abholen“" });
  expect(claim).toHaveBeenCalledWith("wa_partner_claim", expect.objectContaining({ reporting: true, outcome: "unknown" }));
  // The receipt overtook this report. Another worker may already have announced it.
  state.latest = { state: "delivered", template: false };
  await drainPartnerNotices(db, config);
  expect(send).toHaveBeenCalledTimes(2);
});

it("keeps bad news until the sender can receive it, but drops it after an opt-out", async () => {
  const { db, state } = fixture();
  vi.useFakeTimers().setSystemTime(new Date("2026-12-28T10:00:00Z"));
  store(state, { ...request, created: "2026-12-27T09:00:00.000Z" });
  forSender(state);
  Object.assign(state.outbox, { state: "failed", report: true, created_at: "2026-12-27T09:00:00Z" });
  state.row.last_inbound_at = "2026-12-27T09:00:00Z";
  await drainPartnerNotices(db, config);
  expect(state.patches.at(-1)).toEqual({ due: "2026-12-28T10:15:00.000Z" });
  state.outbox.state = "delivered";
  await drainPartnerNotices(db, config);
  expect(state.patches.at(-1)).toEqual({ report: false });
  state.hidden = true;
  await drainPartnerNotices(db, config);
  expect(state.patches.at(-1)).toEqual({ due: "2026-12-28T10:15:00.000Z" });
  state.own.nudges_enabled = false;
  await drainPartnerNotices(db, config);
  expect(state.patches.at(-1)).toEqual({ report: false });
  expect(deliverWhatsAppMessage).not.toHaveBeenCalled();
});

it.each([["2026-12-28T09:58:00Z", "10:01"], ["2026-12-28T09:00:00Z", "10:06"], ["2026-12-27T19:30:00Z", "10:15"]])(
  "moves a failing row created at %s behind the others without touching a claimed one", async (created, next) => {
    const { db, state } = fixture();
    vi.useFakeTimers().setSystemTime(new Date("2026-12-28T10:00:00Z"));
    store(state, { ...request, created });
    state.outbox.created_at = created;
    state.row.last_inbound_at = "2026-12-28T09:00:00Z";
    state.claimError = true;
    await drainPartnerNotices(db, config);
    expect(state.patches).toEqual([{ due: "2026-12-28T" + next + ":00.000Z" }]);
    expect(state.guards).toEqual([["ticket", state.ticket], ["state", "waiting"], ["report", false]]);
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

it.each([
  "Kannst du Montag oder Dienstag einkaufen?",
  "Kannst du kommenden Freitag das Paket holen?",
  "Could you pick up groceries on Monday or Tuesday?",
])("keeps a scheduling choice in a regular signed family request: %s", async text => {
  const { db, state } = fixture();
  const msg = { command: "text" as const, to: config.number, text: "Frag Ben: " + text };
  const card = await previewRequest(db, config, job, auth, msg, "Ben", text);
  expect(card.refs?.spokenRequest?.text).toBe(text);
  expect(card.refs?.spokenRequest?.handoff).toBeUndefined();
  expect(card.buttons).toHaveLength(2);
  expect(state.saves).toBe(0);
  state.sealed = storeContext(config, job.binding, job.event_key, auth, card.refs!);
  const click = { command: "button" as const, to: config.number, text: "", context: "sent", button: card.buttons![0].id };
  expect(await decideRequest(db, config, job, auth, click)).toBeNull();
  expect(state.saves).toBe(1);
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
  // Saving changed the revision. Neither button may now deny what was sent.
  state.revision = randomUUID();
  for (const button of preview.buttons!) {
    const again = await decideRequest(db, config, job, auth, { ...click, button: button.id });
    expect(again?.text).toContain("Familienanfragen");
    expect(again?.text).not.toContain("niemanden");
  }
  expect(state.saves).toBe(1);
});

it("keeps a report private through a separate signed note review and never shortens it", async () => {
  const { db, state } = fixture();
  const text = "Morgen holt Ben Mia ab.";
  const msg = { command: "text" as const, to: config.number, text, messageId: "incoming" };
  const partial = await previewRequest(db, config, job, auth, msg, "Ben", "Ben Mia", "de", true);
  expect(partial.buttons).toBeUndefined();
  const card = await previewRequest(db, config, job, auth, msg, "Ben", text, "de", true);
  expect(card.text).toContain(text);
  expect(card.buttons?.map(button => button.title)).toEqual(["Ja, so fragen", "Notiz prüfen", "Verwerfen"]);
  state.sealed = storeContext(config, job.binding, job.event_key, auth, card.refs!);
  const click = { command: "button" as const, to: config.number, text: "ignored", context: "sent", button: card.buttons![1].id };
  const review = await decideRequest(db, config, job, auth, click);
  expect(review?.text).toContain(text);
  expect(review?.refs?.preference?.action).toMatchObject({ kind: "familyNote", action: "add", text });
  expect(review?.buttons?.[0].title).toBe("Merken");
  expect(state.saves).toBe(0);
  expect(deliverWhatsAppMessage).not.toHaveBeenCalled();
});

it("never sends a voice request on a forwarded, forged or stale confirmation", async () => {
  const { db, state } = fixture();
  const outdated = /^(?!.*niemanden).*„Familienanfragen“/u;
  const preview = await previewRequest(db, config, job, auth, { command: "text", to: config.number, text: "Frag Ben" },
    "Ben", "ob er Mia abholt");
  expect(preview.text).toContain("Ben");
  expect(preview.text).toContain("ob er Mia abholt");
  state.sealed = storeContext(config, job.binding, job.event_key, auth, preview.refs!);
  const click = { command: "button" as const, to: config.number, text: "", context: "sent", button: preview.buttons![0].id };
  expect((await decideRequest(db, config, job, auth, { ...click, forwarded: true }))?.text).toMatch(outdated);
  expect((await decideRequest(db, config, job, auth, { ...click, button: click.button+"x" }))?.text).toMatch(outdated);
  state.role = "Sohn";
  expect((await decideRequest(db, config, job, auth, click))?.text).toMatch(outdated);
  state.role = "Tochter";
  state.consent = false;
  expect((await decideRequest(db, config, job, auth, click))?.text).toMatch(outdated);
  state.consent = true;
  expect((await decideRequest(db, config, job, auth, {...click,button:preview.buttons![1].id}))?.text).toBe("Verworfen. Ich habe niemanden gefragt.");
  expect(state.saves).toBe(0);
  state.source = randomUUID();
  expect((await decideRequest(db, config, job, auth, click))?.text).toMatch(outdated);
  expect(deliverWhatsAppMessage).not.toHaveBeenCalled();
});

it("offers opt-in at pairing without overwriting a newer preference", async () => {
  const { pairingChoice, answerChoice } = await import("../nudge-choice");
  const offer = pairingChoice(config, job.binding, phone, "Verbinden");
  expect(offer.text).toContain("Ohne Zustimmung bleibt es aus");
  const click = { command: "button" as const, to: phone, text: "", context: "sent", button: offer.buttons![0].id };
  const current = { nudges_enabled: false };
  let broken = "";
  const maybeSingle = vi.fn().mockResolvedValueOnce({ data: { binding: job.binding } })
    .mockImplementation(() => broken === "save" ? { error: {} } : { data: null });
  const upsert = vi.fn(() => ({ select: () => ({ maybeSingle }) }));
  const select = () => ({ eq: () => ({ maybeSingle: () => broken === "read" ? { error: {} } : { data: current } }) });
  const db = { from: () => ({ upsert, select }), rpc: () => broken === "consent" ? { error: {} } : { data: {} } } as unknown as Parameters<typeof answerChoice>[0];
  await answerChoice(db, config, job, { ...click, forwarded: true });
  await answerChoice(db, config, { ...job, binding: randomUUID() }, click);
  expect(upsert).not.toHaveBeenCalled();
  expect((await answerChoice(db, config, job, click)).text).toContain("sind an");
  expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ binding: job.binding, nudges_enabled: true }),
    { onConflict: "binding", ignoreDuplicates: true });
  expect((await answerChoice(db, config, job, click)).text).toContain("nicht mehr aktiv");
  current.nudges_enabled = true;
  expect((await answerChoice(db, config, job, click)).text).toContain("sind an");
  expect((await answerChoice(db, config, job, { ...click, button: offer.buttons![1].id })).text).toContain("nicht mehr aktiv");
  for (const fail of ["consent", "save", "read"]) {
    broken = fail;
    await expect(answerChoice(db, config, job, click)).rejects.toThrow();
  }
});

it("invalidates old removal controls when a person accepts and rechecks the withdrawing actor", () => {
  const before = removeButton(config, job.binding, request);
  const accepted = { ...request, answer: "accepted" as const, answered: new Date().toISOString() };
  const shared = { ...memory, requests: [accepted] };
  expect(buttonDecision(config, job.binding, shared, from.actor, before.id)).toBeUndefined();
  const after = removeButton(config, job.binding, accepted);
  expect(buttonDecision(config, job.binding, shared, from.actor, after.id)?.op).toBe("zurückziehen");
  expect(buttonDecision(config, job.binding, shared, randomUUID(), after.id)).toBeUndefined();
  expect(buttonDecision(config, binding, shared, to.actor, after.id)).toBeUndefined();
});

it("can reach older long requests and does not let a page button mutate them", async () => {
  const { db } = fixture();
  const rows = Array.from({length: 10}, (_, i) => ({...request, id:String(i).padStart(8, "0"),
    text: "Gruppe " + i + " " + "x".repeat(145) }));
  const state = { revision: null, family_revision: randomUUID(), sealed: null,
    family_sealed: seal(familyMemoryCipherConfig(config), familyMemoryKey(auth.family), { ...memory, requests: rows }) };
  vi.spyOn(db, "rpc").mockImplementation((name) => {
    expect(name).toBe("wa_memory_read");
    return { data: state } as never;
  });
  const reader = memoryStore(db, config, job, auth);
  let page = await reader.handle({kind:"familyRequest", action:"list"}, phone);
  for (let i=9; i>=0; i--) {
    expect(page!.text).toContain("Gruppe " + i);
    expect(page!.text.length).toBeLessThanOrEqual(1024);
    page = await reader.handle({kind:"familyRequest", action:"button", button: page!.buttons!.at(-1)!.id}, phone);
  }
  state.family_revision = randomUUID();
  expect((await reader.handle({kind:"familyRequest", action:"button", button:page!.buttons!.at(-1)!.id}, phone))?.buttons).toBeUndefined();
});
