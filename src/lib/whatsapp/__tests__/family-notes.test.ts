// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as assistant from "@/lib/agent/assistant";
import type { FamilyNoteQuery } from "@/lib/agent/family-notes";
import { sharedFamilyMemorySchema, type Memory } from "@/lib/agent/memory";
import { decidePreference } from "../preferences";
import { digest, open, seal } from "../config";
import { storeContext } from "../context";
import { dialog } from "../dialog";
import { familyMemoryKey, memoryKey } from "../memory";
import type { Inbound, Reply } from "../messages";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));
vi.mock("../family", async (original) => ({ ...(await original<object>()), loadFamily: async () => undefined }));
vi.mock("@/lib/ai/consent", () => ({ hasAiDataSharingConsent: async () => true }));

const config = { phoneId: "123", number: "49123456789", version: "v27.0",
  access: "", verify: "", secret: "", key: randomBytes(32).toString("hex") };
const job = { id: 1, lease: randomUUID(), binding: randomUUID(), subject: digest(config, "sender", config.number),
  received_at: "2026-05-04T10:00:00Z", event_key: digest(config, "inbound", "message") };
const auth = { actor: randomUUID(), family: randomUUID(), scopes: ["tasks.read", "tasks.propose"] };
const rpc = vi.fn();
const client = { rpc } as unknown as Parameters<typeof dialog>[0];
let row: { revision: string | null; sealed: string | null; family_revision: string | null; family_sealed: string | null };
let record: { source: string; sealed: string } | null;
let sent: { text: string } | undefined;
const converse = vi.spyOn(assistant, "converse");

const message = (text: string, patch: Partial<Inbound> = {}): Inbound =>
  ({ command: "text", to: config.number, messageId: "a", text, ...patch });
const send = (text: string, patch?: Partial<Inbound>, transcribed = false) =>
  dialog(client, config, job, auth, message(text, patch), undefined, false, transcribed);
const understood = (patch: Partial<FamilyNoteQuery>) => converse.mockResolvedValueOnce({ familyNote:
  { action: "add", permission: "explicit", language: "de", text: null, keywords: [], ...patch } });
const saves = () => rpc.mock.calls.filter(([name]) => name === "wa_memory_save");
const notes = () => row.family_sealed
  ? sharedFamilyMemorySchema.parse(open(config, familyMemoryKey(auth.family), row.family_sealed)).notes : [];
function store(memory: Partial<Memory> & { notes: string[] }) {
  row = { revision: randomUUID(), sealed: seal(config, memoryKey(job.binding, auth), { version: 1 }),
    family_revision: randomUUID(), family_sealed: seal(config, familyMemoryKey(auth.family), { version: 1, ...memory }) };
}
function tap(preview: Reply | null, yes = true): Inbound {
  record = { source: job.event_key, sealed: storeContext(config, job.binding, job.event_key, auth, preview!.refs!) };
  return { command: "button", text: "", to: config.number, context: "sent", button: preview!.buttons!.at(yes ? 0 : -1)!.id };
}
const decide = (button: Inbound) => decidePreference(client, config, job, auth, button);

beforeEach(() => {
  converse.mockReset();
  create.mockReset();
  record = null;
  sent = undefined;
  for (const name of ["ORDILO_AGENT_WHATSAPP", "ORDILO_AGENT_LOOP"]) vi.stubEnv(name, "1");
  vi.stubEnv("ORDILO_AGENT_WHATSAPP_BINDINGS", job.binding);
  vi.stubEnv("ORDILO_WHATSAPP_PILOT_RECIPIENT", config.number);
  vi.stubEnv("BILLING_ENTITLEMENTS_ENABLED", "0");
  store({ notes: ["Oma mag keine Nüsse", "Schulmappe im Flur"] });
  rpc.mockReset().mockImplementation(async (name, args) => {
    if (name === "wa_memory_read") return { data: row };
    if (name === "wa_agent_context") return { data: record };
    if (name === "wa_reserve") return { data: {} };
    if (name === "wa_revision_sources") return { data: [] };
    if (name !== "wa_memory_save") throw Error("Unexpected RPC " + name);
    if (args.update_family === false) {
      expect(args.expected).toBe(row.revision);
      expect(args.family_sealed).toBeUndefined();
      row = { ...row, revision: randomUUID(), sealed: args.sealed_value };
      return { data: true };
    }
    expect(args).toMatchObject({ expected: row.revision, expected_family: row.family_revision, update_family: true });
    sent = open(config, "outbox:" + job.event_key, args.content) as { text: string };
    row = { revision: randomUUID(), sealed: args.sealed_value, family_revision: randomUUID(), family_sealed: args.family_sealed };
    return { data: true };
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("family notes in any wording", () => {
  it("shows a preview first and saves the speaker's words after one tap", async () => {
    understood({ text: "Anneannem badem sevmiyor", language: "de" });
    const preview = await send("Şunu aklında tut: Anneannem badem sevmiyor");
    expect(preview?.text).toBe("Soll ich mir das merken? Deine Familie kann es sehen.\n\n„Anneannem badem sevmiyor“");
    expect(preview?.buttons?.map((button) => button.title)).toEqual(["Merken", "Verwerfen"]);
    expect(saves()).toHaveLength(0);
    expect(await decide(tap(preview))).toBeNull();
    expect(notes()).toEqual(["Oma mag keine Nüsse", "Schulmappe im Flur", "Anneannem badem sevmiyor"]);
    expect(sent?.text).toContain("für die Familie gemerkt");
  });

  it("previews overlapping entries without replacing or sharing them silently", async () => {
    understood({ text: "Schulmappe im Keller" });
    const preview = await send("Bitte für alle merken: Schulmappe im Keller");
    expect(preview?.text).toContain("Schulmappe im Flur");
    expect(preview?.text).toContain("Schulmappe im Keller");
    expect(preview?.text).not.toContain("Nüsse");
    expect(saves()).toHaveLength(0);
    await decide(tap(preview));
    expect(notes()).toEqual(["Oma mag keine Nüsse", "Schulmappe im Flur", "Schulmappe im Keller"]);
  });

  it("does not delete or save anything for a misleading beginning", async () => {
    for (const text of ["Vergiss nicht, dass Mia morgen Turnen hat", "Merk dir bitte nichts mehr von allein", "Vergiss es"]) {
      converse.mockResolvedValueOnce({ private: true, text: "ok" });
      expect((await send(text))?.text).toBe("ok");
      expect(converse).toHaveBeenLastCalledWith(expect.objectContaining({ allowFamilyNotes: true, text }));
    }
    expect(saves()).toHaveLength(0);
  });

  it.each(["Merk dir: Geschenk für Bo, aber das bleibt unter uns",
    "Merk dir bitte: Surprise, don't tell Enno",
    "Ändere Notiz „Schulmappe im Flur“ in „Geschenk im Schrank, solo para mí“"])(
    "reads the full restriction and never learns the rejected edit: %s", async text => {
      understood({ permission: "sensitive", text: "Geschenk" });
      const result = await send(text);
      expect(converse).toHaveBeenLastCalledWith(expect.objectContaining({ text, allowFamilyNotes: true }));
      expect(result?.buttons).toBeUndefined();
      expect(saves()).toHaveLength(0);
      const { shouldStageLearning } = await import("../inbox");
      expect(shouldStageLearning(job, message(text), {})).toBe(false);
    });

  it("requires a signed preview even for a marked command and keeps exact removal local", async () => {
    understood({ text: "Turnbeutel im Auto" });
    const preview = await send("Merk dir: Turnbeutel im Auto");
    expect(preview?.text).toContain("Familie");
    expect(saves()).toHaveLength(0);
    await decide(tap(preview));
    expect(await send("Vergiss Schulmappe im Flur")).toBeNull();
    expect(notes()).toEqual(["Oma mag keine Nüsse", "Turnbeutel im Auto"]);
    expect(converse).toHaveBeenCalledOnce();
  });

  it("does not learn a private statement even if it is classified as ordinary talk", async () => {
    const { shouldStageLearning } = await import("../inbox");
    expect(shouldStageLearning(job, message("Keep this private, I bought a present."), {})).toBe(false);
  });

  it("lets a question about a private school reach the interpreter", async () => {
    for (const text of ["Ist das eine private Schule?", "Does Bo go to a private school?"]) {
      converse.mockResolvedValueOnce({ private: true, text: "ok" });
      expect((await send(text))?.text).toBe("ok");
      expect(converse).toHaveBeenLastCalledWith(expect.objectContaining({ text }));
    }
    expect(saves()).toHaveLength(0);
  });

  it("names the exact note before it is deleted or replaced", async () => {
    understood({ action: "remove", keywords: ["Oma", "Nüssen"] });
    const removal = await send("Das mit Oma und den Nüssen kannst du vergessen");
    expect(removal?.text).toContain("löschen?\n\n„Oma mag keine Nüsse“");
    expect(JSON.stringify(removal?.refs)).not.toContain("Nüsse");
    understood({ action: "replace", keywords: ["Nüsse"], text: "Oma mag keine Mandeln" });
    const change = await send("Statt Nüsse: Oma mag keine Mandeln");
    expect(change?.text).toContain("Bisher\n„Oma mag keine Nüsse“\n\nNeu\n„Oma mag keine Mandeln“");
    await decide(tap(change));
    expect(notes()).toEqual(["Oma mag keine Mandeln", "Schulmappe im Flur"]);
  });

  it("shows notes to a person who may only read, but changes nothing", async () => {
    const reader = { ...auth, scopes: ["tasks.read"] };
    row.sealed = seal(config, memoryKey(job.binding, reader), { version: 1 });
    understood({ action: "show" });
    expect((await dialog(client, config, job, reader, message("Show everything you remembered")))?.text).toContain("Schulmappe im Flur");
    expect(converse).toHaveBeenLastCalledWith(expect.objectContaining({ allowFamilyNotes: true }));
    understood({ action: "remove", keywords: ["Schulmappe"] });
    const refused = await dialog(client, config, job, reader, message("Forget the Schulmappe"));
    expect(refused?.buttons).toBeUndefined();
    expect(refused?.text).toContain("fehlt mir hier die Freigabe");
    expect(saves()).toHaveLength(0);
  });

  it("lists the notes when the wish fits none of them", async () => {
    understood({ action: "remove", keywords: ["almonds"] });
    const reply = await send("Forget the almonds");
    expect(reply?.buttons).toBeUndefined();
    expect(reply?.text).toContain("Dazu finde ich keine Notiz.");
    expect(reply?.text).toContain("• Schulmappe im Flur");
  });

  it.each(["changed", "cancelled", "expired", "other person", "read only"])("ignores a tap that no longer fits: %s", async (reason) => {
    understood({ action: "clear" });
    const preview = await send("Forget everything about us");
    expect(preview?.text).toContain("ganze Familie");
    const button = tap(preview, reason !== "cancelled");
    if (reason === "changed") store({ notes: ["Oma mag keine Nüsse", "Neu"] });
    if (reason === "expired") vi.spyOn(Date, "now").mockReturnValue(Date.now() + 700000);
    const access = reason === "other person" ? { ...auth, actor: randomUUID() }
      : reason === "read only" ? { ...auth, scopes: ["tasks.read"] } : auth;
    expect((await decidePreference(client, config, job, access, button))?.text).toMatch(/nichts geändert/u);
    expect(saves()).toHaveLength(0);
    vi.mocked(Date.now).mockRestore?.();
  });

  it("clears and stops learning only after the tap", async () => {
    understood({ action: "stopLearning" });
    await decide(tap(await send("Merk dir bitte nichts mehr von allein")));
    expect(open(config, memoryKey(job.binding, auth), row.sealed!)).toMatchObject({ learningOff: true });
    expect(notes()).toHaveLength(2);
    understood({ action: "clear" });
    const confirmation = await decide(tap(await send("Forget everything about us")));
    expect(confirmation?.text).toContain("Anzahl 2");
    expect(notes()).toHaveLength(2);
    await decide(tap(confirmation));
    expect(open(config, memoryKey(job.binding, auth), row.sealed!)).toEqual({ version: 1, learningOff: true });
    expect(row.family_sealed).toBeNull();
    expect(sent?.text).toContain("gemeinsamen Notizen sind gelöscht");
  });

  it.each(["shared", "private"] as const)("limits a confirmed bulk removal to %s notes", async scope => {
    const party = () => ({ actor: randomUUID(), member: randomUUID() });
    const date = new Date().toISOString();
    const requests = [{ id: "abcdef12", from: party(), to: party(), text: "Übernimmst du den Dienst?",
      created: date, answer: "accepted" as const, answered: date }];
    store({ notes: ["Dachboden", "Keller"], requests, shopping: ["Birnen"] });
    const key = memoryKey(job.binding, auth);
    row.sealed = seal(config, key, { version: 1, privateNotes: ["Überraschung"], learningOff: true });
    const choice = await send("Vergiss alles");
    expect(choice?.buttons?.map(b => b.title)).toEqual(["Gemeinsame Notizen", "Private Notizen", "Verwerfen"]);
    expect(JSON.stringify(choice)).not.toContain("Dienst");
    const first = tap(choice);
    const confirmation = await decide({ ...first, button: choice!.buttons![scope === "shared" ? 0 : 1].id });
    expect(confirmation?.text).toContain(scope === "shared" ? "Anzahl 2" : "Anzahl 1");
    expect(saves()).toHaveLength(0);
    const click = tap(confirmation);
    await decide(click);
    expect(open(config, familyMemoryKey(auth.family), row.family_sealed!)).toMatchObject({
      notes: scope === "shared" ? [] : ["Dachboden", "Keller"], requests, shopping: ["Birnen"],
    });
    expect(open(config, key, row.sealed!)).toEqual({ version: 1, learningOff: true,
      ...(scope === "shared" && { privateNotes: ["Überraschung"] }) });
    await decide(click);
    expect(saves()).toHaveLength(1);
    expect(converse).not.toHaveBeenCalled();
  });

  it("refuses an outdated final confirmation and unscoped legacy cards", async () => {
    const choice = await send("Vergiss alles");
    const confirmation = await decide(tap(choice));
    const click = tap(confirmation);
    row.family_revision = randomUUID();
    await decide(click);
    row.family_revision = choice!.familyMemoryRevision!;
    const action = choice!.refs!.preference!.action;
    if (action.kind !== "familyNote") throw Error();
    delete action.clearScope;
    await decide(tap(choice));
    expect(saves()).toHaveLength(0);
  });

  it("withdraws the tool when a second message joins while the turn is being prepared", async () => {
    converse.mockResolvedValue({ private: true, text: "ok" });
    const first = message("From now on");
    await dialog(client, config, job, auth, first, undefined, false, false, async () => {
      Object.assign(first, { text: "From now on\nanswer shorter please", fragmentCount: 2 });
      return undefined;
    });
    expect(converse).toHaveBeenCalled();
    expect(converse.mock.calls[0][0].allowFamilyNotes).toBe(false);
  });

  it("uses the existing signed preview for style changes", async () => {
    converse.mockResolvedValueOnce({ stylePreview: { length: "short", emoji: "avoid", tone: null }, cardLanguage: "de" });
    const preview = await send("Fass dich bitte in Zukunft kürzer, ohne Smileys");
    expect(preview?.refs?.preference?.action).toMatchObject({ kind: "style", changes: { length: "short", emoji: "avoid" } });
    expect(preview?.buttons).toHaveLength(2);
    expect(saves()).toHaveLength(0);
  });

  it("answers in the speaker's language without sending a note to the translator", async () => {
    create.mockImplementation(async ({ input }: { input: string }) => {
      const data = JSON.parse(input);
      return { status: "completed", output_text: JSON.stringify(data.result ? {
        comparisons: Object.fromEntries(Object.keys(data.original).map(key => [key, "equivalent"])),
        issue: null, approved: true, correction: null,
      }
        : "list" in data.original ? { ...data.original, list: "Esto es lo que he guardado", askAdd: "¿Lo guardo para tu familia?", add: "Guardar" } : data.original) };
    });
    understood({ action: "show", language: "es" });
    const list = await send("Enséñame todo lo que has guardado");
    expect(list?.text).toBe("Esto es lo que he guardado\n• Oma mag keine Nüsse\n• Schulmappe im Flur");
    understood({ text: "A la abuela le gusta el té", language: "es" });
    const preview = await send("Recuerda esto: A la abuela le gusta el té");
    expect(preview?.text).toBe("¿Lo guardo para tu familia?\n\n„A la abuela le gusta el té“");
    expect(preview?.buttons?.[0].title).toBe("Guardar");
    expect(create).toHaveBeenCalled();
    expect(JSON.stringify(create.mock.calls)).not.toMatch(/Nüsse|abuela/u);
  });

  it.each([
    ["forwarded", { forwarded: true }, false],
    ["quoted", { context: "sent" }, false],
    ["joined fragments", { fragmentCount: 2 }, false],
    ["spoken", { messageId: undefined }, true],
  ] as const)("is not offered for a %s message", async (_, patch, transcribed) => {
    converse.mockResolvedValue({ private: true, text: "ok" });
    await send("Please keep in mind that grandma likes tea", patch, transcribed);
    for (const [input] of converse.mock.calls) expect(input.allowFamilyNotes).toBe(false);
    expect(saves()).toHaveLength(0);
  });
});
