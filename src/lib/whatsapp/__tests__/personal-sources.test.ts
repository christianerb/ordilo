// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { personalSourceReply, sourceStillLinked } from "../personal-sources";
import { grantLabel } from "@/lib/personal-sources/oauth";
import { seal } from "../config";
import { replySchema } from "../messages";

const key = randomBytes(32).toString("hex");
const auth = { actor: randomUUID(), scopes: ["tasks.read"] };
const job = { binding: randomUUID(), id: 1, lease: randomUUID() };
const msg = { text: "Gmail", command: "text" as const, to: "4917612345678", messageId: randomUUID() };
const revision = randomUUID();
const grant = seal({ key }, grantLabel(auth.actor, job.binding, "gmail"), { refresh: randomUUID() });
const rpc = vi.fn();
const read = vi.fn();
const client = { rpc, from: () => ({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
  not: vi.fn().mockReturnThis(), maybeSingle: read }) } as unknown as Parameters<typeof personalSourceReply>[0];

beforeEach(() => {
  vi.stubEnv("ORDILO_CONNECT_KEY", key);
  vi.stubEnv("ORDILO_CONNECT_ORIGIN", "https://ordilo.example");
  vi.stubEnv("ORDILO_GOOGLE_CLIENT_ID", "test");
  vi.stubEnv("ORDILO_GOOGLE_CLIENT_SECRET", randomUUID());
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ token_type: "Bearer", access_token: "mock" }))
    .mockResolvedValueOnce(Response.json({ messages: [] })));
  rpc.mockResolvedValue({ data: {} });
  read.mockResolvedValue({ data: { sealed: grant, revision } });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetAllMocks(); });

it("binds the private answer to the grant until final delivery", async () => {
  const output = replySchema.parse(await personalSourceReply(client, job, auth, msg));
  expect(output).toMatchObject({ private: true, personalLookup: true, sourceRead: { revision, source: "gmail" } });
  expect(output.text).toContain("Keine ungelesenen");
  expect(output).not.toHaveProperty("refs");
  expect(fetch).toHaveBeenCalledTimes(2);
  read.mockResolvedValueOnce({ data: { revision: randomUUID() } });
  expect(await sourceStillLinked(client, job, msg.to, output.sourceRead!)).toBe(false);
});

it("refuses a forwarded command, a different actor, missing read scope or withdrawn consent before provider access", async () => {
  await personalSourceReply(client, job, auth, { ...msg, forwarded: true });
  await personalSourceReply(client, job, { ...auth, actor: randomUUID() }, msg);
  await personalSourceReply(client, job, { ...auth, scopes: [] }, msg);
  rpc.mockResolvedValue({ data: null });
  await personalSourceReply(client, job, auth, msg);
  expect(fetch).not.toHaveBeenCalled();
});

it("rechecks the connection between token refresh and account access", async () => {
  read.mockResolvedValueOnce({ data: { sealed: grant, revision } }).mockResolvedValueOnce({ data: null });
  const result = await personalSourceReply(client, job, auth, msg);
  expect(result?.sourceRead).toBeUndefined();
  expect(fetch).toHaveBeenCalledOnce();
});

it("reads the encrypted phone snapshot without sending it to a provider and rejects a replaced source", async () => {
  const { phoneLabel } = await import("@/lib/personal-sources/iphone");
  const synced = Date.now();
  const data = { from: new Date(synced - 2*86400000).toISOString(),
    until: new Date(synced + 5*86400000).toISOString(), events: [] };
  read.mockResolvedValueOnce({ data: { sealed: seal({ key }, phoneLabel(auth.actor, job.binding), { data, synced }), revision } });
  const reply = replySchema.parse(await personalSourceReply(client, job, auth, { ...msg, text: "Apple Kalender morgen" }));
  expect(reply).toMatchObject({ private: true, personalLookup: true, sourceRead: { revision, source: "apple-calendar" } });
  expect(reply.text).toContain("Stand");
  expect(fetch).not.toHaveBeenCalled();
  read.mockResolvedValueOnce({ data: null });
  expect(await sourceStillLinked(client, job, msg.to, reply.sourceRead!)).toBe(false);
});
