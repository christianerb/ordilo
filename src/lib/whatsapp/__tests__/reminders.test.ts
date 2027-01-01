// @vitest-environment node
import { randomBytes, randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { open } from "../config";
import { decideReminder, offerReminder, scheduledBriefing } from "../reminders";
import { replySchema } from "../messages";

const config = { number: "49123456789", phoneId: "123", access: "", key: randomBytes(32).toString("hex"),
  secret: "", verify: "", version: "v27.0" };
const job = { id: 1, lease: randomUUID(), binding: randomUUID(), event_key: "a".repeat(64), received_at: new Date().toISOString() };
const msg = { command: "button" as const, to: config.number, text: "", context: "sent" };

it("requires a signed choice, bounds reminders and keeps the message encrypted", async () => {
  const rpc = vi.fn().mockResolvedValue({ data: true });
  const client = { rpc } as unknown as Parameters<typeof offerReminder>[0];
  const text = "Koffer packen";
  await offerReminder(client, config, job, msg.to, { at: new Date(Date.now() + 86400000).toISOString(), text });
  expect(rpc).not.toHaveBeenCalled();
  await offerReminder(client, config, job, msg.to, { at: new Date(Date.now() + 3600000).toISOString(), text });
  const args = rpc.mock.calls[0][1];
  expect(JSON.stringify(args)).not.toContain(text);
  const preview = replySchema.parse(open(config, "outbox:" + job.event_key, args.content));
  expect(preview.text).toContain(text);
  expect(preview.text).not.toContain("später");
  expect(preview.reminder).toBe(true);
  const button = preview.buttons![0].id;
  await decideReminder(client, config, job, { ...msg, button: button + "a" });
  expect(rpc).toHaveBeenCalledOnce();
  await decideReminder(client, config, job, { ...msg, button });
  expect(rpc.mock.calls[1][1]).toMatchObject({ operation: "confirm", original: job.event_key });
  expect(open(config, "outbox:" + job.event_key, rpc.mock.calls[1][1].content)).toMatchObject({ reminder: true });
  expect(open(config, "outbox:" + args.next_event, args.body)).toMatchObject({ reminder: true, deferred: true, private: true, expires: args.due_at });
});

it("schedules one briefing with a signed preview and no stored task data", async () => {
  const now = "2026-12-17T17:00:00Z";
  expect(scheduledBriefing("Abendbriefing um 20 Uhr",now)?.briefing).toBe("2026-12-18");
  expect(scheduledBriefing("Morgenbriefing morgen um 7 Uhr",now)?.briefing).toBe("2026-12-18");
  expect(scheduledBriefing("Morgenbriefing täglich um 7 Uhr",now)).toBeUndefined();
  const rpc = vi.fn().mockResolvedValue({ data: true });
  const client = { rpc } as unknown as Parameters<typeof offerReminder>[0];
  const schedule = scheduledBriefing("Abendbriefing in 20 Minuten",job.received_at)!;
  await offerReminder(client,config,job,msg.to,schedule);
  const args = rpc.mock.calls[0][1];
  expect(open(config,"outbox:"+args.next_event,args.body)).toMatchObject({ briefing: schedule.briefing, text: "", deferred: true, reminder: true });
  const proposal = replySchema.parse(open(config,"outbox:"+job.event_key,args.content));
  expect(proposal.text).toContain("einmalig");
  expect(proposal.buttons).toHaveLength(2);
});

it("keeps a verified translation through delivery and authenticates its locale on tap", async () => {
  const { cardCopy } = await import("@/lib/agent/card-copy");
  const chat = await import("@/lib/ai/chat-client");
  const create = vi.fn().mockImplementationOnce(async ({ input }) => ({
    status: "completed", output_text: JSON.stringify({ ...JSON.parse(input).original,
      ask: "¿Te recuerdo «{subject}» el {when}?", confirm: "Sí", cancel: "Cancelar",
      saved: "Te avisaré.", due: "A las {time}" }),
  })).mockImplementationOnce(async ({ input }) => ({
    status: "completed", output_text: JSON.stringify({
      comparisons: Object.fromEntries(Object.keys(JSON.parse(input).original).map(key => [key, "equivalent"])),
      issue: null, approved: true, correction: null,
    }),
  }));
  const spy = vi.spyOn(chat, "chatClient").mockReturnValue({ responses: { create } } as unknown as ReturnType<typeof chat.chatClient>);
  try {
    const rpc = vi.fn().mockResolvedValue({ data: true });
    const client = { rpc } as unknown as Parameters<typeof offerReminder>[0];
    const text = "Llamar a Jacinta";
    const copy = await cardCopy("reminder", "es-MX", "synthetic");
    await offerReminder(client, config, job, msg.to, { at: new Date(Date.now() + 3600000).toISOString(), text }, copy);
    const args = rpc.mock.calls[0][1];
    const preview = replySchema.parse(open(config, "outbox:" + job.event_key, args.content));
    expect(preview.text).toContain("¿Te recuerdo «" + text + "»");
    expect(preview.buttons?.map(b => b.title)).toEqual(["Sí", "Cancelar"]);
    expect(open(config, "outbox:" + args.next_event, args.body)).toMatchObject({ text: expect.stringMatching(/^A las /) });
    const button = preview.buttons![0].id;
    await decideReminder(client, config, job, { ...msg, button: button.replace("es-MX", "fr") });
    expect(rpc).toHaveBeenCalledOnce();
    await decideReminder(client, config, job, { ...msg, button });
    expect(open(config, "outbox:" + job.event_key, rpc.mock.calls[1][1].content)).toMatchObject({ text: "Te avisaré." });
    expect(create).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(create.mock.calls)).not.toContain(text);
  } finally { spy.mockRestore(); }
});
