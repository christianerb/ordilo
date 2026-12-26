// @vitest-environment node
import { expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { activityReply } from "../activity";
import { replySchema } from "../messages";

const job = { binding: randomUUID(), id: 8, lease: randomUUID() };
const msg = { command: "text" as const, to:"4917612345678", messageId: randomUUID(), text: "Was hast du zuletzt gemacht?" };
const rpc = vi.fn();
const client = { rpc } as unknown as Parameters<typeof activityReply>[0];

it("lists only known categories without body text or action claims",async () => {
  const stamp = "2026-03-29T08:00:00Z";
  rpc.mockResolvedValueOnce({ data: { items: [{ stamp, kind:"upload" }, { stamp, kind:"Privat" }] } });
  const reply = replySchema.parse(await activityReply(client, job, msg, ["tasks.read"]));
  expect(reply).toMatchObject({ private:true, personalLookup:true, activityRead:true });
  expect(reply.text).toContain("10:00 · Eingang einer Datei");
  expect(reply.text).not.toContain("Privat");
  expect(rpc).toHaveBeenLastCalledWith("wa_read_activity", { job:8, claim:job.lease, erase:false });
});

it("only accepts explicit erasure from the sender and refuses stale access",async () => {
  rpc.mockClear();
  const command = { ...msg, text:"Lösche meinen Aktionsverlauf" };
  await activityReply(client,job,{ ...command,forwarded:true },["tasks.read"]);
  await activityReply(client,job,{ ...command,context:"old" },["tasks.read"]);
  await activityReply(client,job,command,[]);
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValueOnce({ data:null });
  expect((await activityReply(client,job,command,["tasks.read"]))?.text).toContain("nicht verfügbar");
  expect(rpc).toHaveBeenCalledWith("wa_read_activity",{ job:8,claim:job.lease,erase:true });
});
