// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { hasAiDataSharingConsent } from "@/lib/ai/consent";
import { downloadMedia } from "../media";
import { fileDialog } from "../documents";

vi.mock("@/lib/ai/consent", () => ({ hasAiDataSharingConsent: vi.fn() }));
vi.mock("../media", async importOriginal => ({
  ...await importOriginal<typeof import("../media")>(), downloadMedia: vi.fn(),
}));

const config = { number: "49123456789", phoneId: "123", access: "", key: randomBytes(32).toString("hex"),
  secret: "", verify: "", version: "v27.0" };
const job = { id: 1, lease: randomUUID(), binding: randomUUID(), event_key: "a".repeat(64), received_at: new Date().toISOString() };
const msg = { command: "other" as const, to: config.number, text: "",
  media: { id: "1", mime_type: "image/png" as const, sha256: "a".repeat(64) } };
const auth = { actor: randomUUID(), family: randomUUID(), scopes: ["tasks.read"] };
const rpc = vi.fn(), upload = vi.fn();
const client = { rpc, storage: { from: () => ({ upload }) } } as unknown as Parameters<typeof fileDialog>[0];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(hasAiDataSharingConsent).mockResolvedValue(true);
  vi.mocked(downloadMedia).mockResolvedValue(Buffer.from("photo"));
  rpc.mockImplementation(async (name, args) => ({ data: name === "wa_commit_upload" ? args.doc : true }));
  upload.mockResolvedValue({ error: null });
});

it("stores an authorized image with one OCR checkpoint and no decision button", async () => {
  rpc.mockResolvedValueOnce({ data: { source: "older", document: randomUUID() } });
  const result = await fileDialog(client, config, job, auth, msg);
  expect(result?.buttons).toBeUndefined();
  expect(result?.fileRef).toBeTruthy();
  expect(result?.text).toContain("Familienposteingang");
  expect(upload).toHaveBeenCalledOnce();
  const path = upload.mock.calls[0][0];
  expect(path).toContain(auth.family + "/" + result?.fileRef + "/");
  expect(rpc.mock.calls[1][1].kind).toBe("direct_stage");
  const [name, commit] = rpc.mock.calls[2];
  expect(name).toBe("wa_commit_upload");
  expect(commit).toMatchObject({ source_key: job.event_key, reply_to: null, path, doc: result?.fileRef,
    fingerprint: expect.stringMatching(/^[a-f0-9]{64}$/), failure_key: expect.any(String) });
  expect(commit.failure_body).not.toContain(msg.to);
  const { open } = await import("../config");
  expect(open(config, "inbox:" + commit.failure_key, commit.failure_body))
    .toMatchObject({ afterFile: result?.fileRef, arrival: job.event_key, to: msg.to, text: "" });
});

it("only reports failures where free conversation is off", async () => {
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "0");
  rpc.mockResolvedValueOnce({ data: null });
  const result = await fileDialog(client, config, job, auth, msg);
  expect(result?.text).not.toContain("melde mich");
  const commit = rpc.mock.calls[2][1];
  const { open } = await import("../config");
  const queued = open(config, "inbox:" + commit.failure_key, commit.failure_body);
  expect(queued).toMatchObject({ afterFile: result?.fileRef, failureOnly: true });
  expect(queued).not.toHaveProperty("arrival");
  vi.unstubAllEnvs();
});

it("reuses the committed receipt after a worker crash", async () => {
  const document = randomUUID();
  rpc.mockResolvedValueOnce({ data: { source: job.event_key, document } });
  expect(await fileDialog(client, config, job, auth, msg)).toMatchObject({ fileRef: document });
  expect(downloadMedia).not.toHaveBeenCalled();
});

it("does not fetch media without family access or consent", async () => {
  await fileDialog(client, config, job, { ...auth, scopes: ["tasks.propose"] }, msg);
  vi.mocked(hasAiDataSharingConsent).mockResolvedValue(false);
  await fileDialog(client, config, job, auth, msg);
  expect(downloadMedia).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
});

it("never promises storage when access changed or the quota ran out", async () => {
  rpc.mockResolvedValueOnce({ data: null }).mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: false });
  const result = await fileDialog(client, config, job, auth, msg);
  expect(result?.fileRef).toBeUndefined();
  expect(result?.text).toContain("nicht abgelegt");
});

const tap = { ...job, id: 2, event_key: "b".repeat(64) };

async function offerQuestion(question: string) {
  const result = await fileDialog(client, config, job, auth, { ...msg, caption: { question } });
  expect(result?.text).toContain("Familie");
  expect(downloadMedia).not.toHaveBeenCalled();
  expect(rpc).toHaveBeenCalledOnce();
  const offer = rpc.mock.calls[0][1].sealed;
  expect(offer).not.toContain(question);
  rpc.mockResolvedValueOnce({ data: { source: job.event_key, offer } });
  return { command: "button" as const, to: msg.to, text: "", context: "receipt", button: result!.buttons![0].id };
}

it("checks consent again before fetching the approved file", async () => {
  const response = await offerQuestion("What is the deadline?");
  vi.mocked(hasAiDataSharingConsent).mockResolvedValue(false);
  expect((await fileDialog(client, config, tap, auth, response))?.text).toContain("Einwilligung");
  expect(downloadMedia).not.toHaveBeenCalled();
});

it("rejects a tampered approval for a caption", async () => {
  const response = await offerQuestion("Quand faut-il payer ?");
  await fileDialog(client, config, tap, auth, { ...response, button: response.button + "x" });
  expect(downloadMedia).not.toHaveBeenCalled();
});

it("queues only the encrypted file question after signed approval", async () => {
  const { open } = await import("../config");
  const question = "Was muss ich mitbringen?";
  const response = await offerQuestion(question);
  const result = await fileDialog(client, config, tap, auth, response);
  expect(result).toBeNull();
  expect(downloadMedia).toHaveBeenCalledWith(config, msg.media);
  expect(rpc.mock.calls[3][1]).toMatchObject({ failure_key: null, failure_body: null });
  const [name, args] = rpc.mock.calls.at(-1)!;
  expect(name).toBe("wa_wait_for_file");
  expect(JSON.stringify(args)).not.toContain(question);
  expect(open(config, "inbox:" + args.next_key, args.sealed)).toMatchObject({
    command: "other", afterFile: args.doc, text: question,
  });
  const receipt = open(config, "outbox:" + tap.event_key, args.acknowledgement);
  expect(receipt).toMatchObject({ fileRef: args.doc, deferred: true, private: true });
  expect(receipt).not.toHaveProperty("statusFile");
});

it("respects a private caption before downloading or storing a photo", async () => {
  const result = await fileDialog(client, config, job, auth, { ...msg, caption: { skip: true } });
  expect(result?.text).toContain("nicht in Ordilo gespeichert");
  expect(downloadMedia).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
});

it("resolves only the adjacent upload for a short follow-up and falls through after a topic change", async () => {
  const question = { command: "text" as const, to: msg.to, text: "Und bis wann?" };
  rpc.mockResolvedValueOnce({ data: null });
  expect(await fileDialog(client, config, job, auth, question)).toBeUndefined();
  expect(rpc).toHaveBeenCalledWith("wa_file_context", { job: job.id, claim: job.lease, reply_to: undefined });
  expect(await fileDialog(client, config, job, auth, { ...question, forwarded: true })).toBeUndefined();
  expect(rpc).toHaveBeenCalledOnce();
});

it("resolves an old quoted message using only keyed digests and rechecks file access", async () => {
  const document = randomUUID();
  rpc.mockResolvedValueOnce({ data: null }).mockResolvedValueOnce({ data: document }).mockResolvedValueOnce({ data: false });
  const result = await fileDialog(client, config, job, auth, {
    command: "text", to: config.number, text: "Wie viel war das?", context: "wamid.previous",
  });
  expect(rpc.mock.calls.map(([name]) => name)).toEqual(["wa_file_context", "wa_quoted_upload", "wa_file_access"]);
  const { inbound_key, receipt_key } = rpc.mock.calls[1][1];
  expect(inbound_key).toMatch(/^[a-f0-9]{64}$/);
  expect(receipt_key).not.toEqual(inbound_key);
  expect(JSON.stringify(rpc.mock.calls)).not.toContain("wamid.previous");
  expect(result?.fileRef).toBeUndefined();
});

it("does not revive an expired action or forwarded quote", async () => {
  rpc.mockResolvedValue({ data: null });
  const quoted = { to: config.number, text: "Was steht im Brief?", context: "wamid.previous" };
  await fileDialog(client, config, job, auth, { ...quoted, command: "text", forwarded: true });
  await fileDialog(client, config, job, auth, { ...quoted, command: "button", button: "store:expired" });
  expect(rpc.mock.calls.map(([name]) => name)).not.toContain("wa_quoted_upload");
});

it("defers unclear captions until an authenticated storage decision", async () => {
  const result = await fileDialog(client, config, job, auth, { ...msg, confirmUpload: true });
  expect(result?.buttons?.map(b => b.title)).toEqual(["Ja, ablegen", "Abbrechen"]);
  expect(rpc.mock.calls[0][1].kind).toBe("offer");
  expect(downloadMedia).not.toHaveBeenCalled();
  expect(upload).not.toHaveBeenCalled();
});

it("warns about repeated bytes and uses the existing reference", async () => {
  const previous = randomUUID();
  rpc.mockResolvedValueOnce({ data: null }).mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: previous });
  const result = await fileDialog(client, config, job, auth, msg);
  expect(result?.fileRef).toBe(previous);
  expect(result?.text).toContain("schon");
});
