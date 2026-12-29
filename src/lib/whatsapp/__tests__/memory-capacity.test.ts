// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { seal } from "../config";
import { memoryStore } from "../memory";

it("preserves the prior ciphertext when a multibyte edit exceeds the storage budget", async () => {
  const config = { number: "49123456789", phoneId: "123", access: "", key: randomBytes(32).toString("hex"),
    secret: "", verify: "", version: "v27.0" };
  const job = { id: 1, lease: randomUUID(), binding: randomUUID(), event_key: "test" };
  const auth = { actor: randomUUID(), family: randomUUID(), scopes: ["tasks.read"] };
  const key = "memory:" + JSON.stringify([job.binding, auth.actor, auth.family, auth.scopes]);
  const notes = Array.from({ length: 12 }, (_,i) => "字".repeat(157)+i);
  const sealed = seal(config,key,{ version: 1,notes });
  expect(sealed.length).toBeLessThan(8192);
  const rpc = vi.fn().mockResolvedValue({ data: { sealed, revision: randomUUID() } });
  const result = await memoryStore({ rpc } as unknown as Parameters<typeof memoryStore>[0],config,job,auth)
    .handle({ kind: "add", note: "界".repeat(160) },config.number);
  expect(result?.text).toContain("Platz");
  expect(rpc).toHaveBeenCalledOnce();
});

it("removes expired private entries with the next change", async () => {
  const config = { number: "49123456789", phoneId: "123", access: "", key: randomBytes(32).toString("hex"),
    secret: "", verify: "", version: "v27.0" };
  const job = { id: 1, lease: randomUUID(), binding: randomUUID(), event_key: "test" };
  const auth = { actor: randomUUID(), family: randomUUID(), scopes: ["tasks.read"] };
  const key = "memory:" + JSON.stringify([job.binding, auth.actor, auth.family, auth.scopes]);
  const sealed = seal(config, key, { version: 1, notes: ["Alte Notiz"], episodes: [{
    category: "experience", text: "Alter Eintrag", recorded: "2026-01-01T00:00:00.000Z",
    expires: "2026-02-01T00:00:00.000Z", source: "a".repeat(64) }] });
  const saved: string[] = [];
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    if (name === "wa_memory_save") { saved.push(String(args.sealed_value)); return { data: true }; }
    return { data: { sealed, revision: randomUUID() } };
  });
  const result = await memoryStore({ rpc } as unknown as Parameters<typeof memoryStore>[0],config,job,auth)
    .handle({ kind: "add", note: "Neue Notiz" },config.number);
  expect(result).toBeNull();
  const { open } = await import("../config");
  const value = open(config, key, saved[0]!) as { episodes?: unknown[]; notes?: string[] };
  expect(value.episodes).toEqual([]);
  expect(value.notes).toContain("Neue Notiz");
});
