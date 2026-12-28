// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { dialog } from "@/lib/whatsapp/dialog";
import { digest, open } from "@/lib/whatsapp/config";
import type { Inbound } from "@/lib/whatsapp/messages";

const { understand, consent, rpc, monthly, reserve, release } = vi.hoisted(() => ({
  understand: vi.fn(), consent: vi.fn(), rpc: vi.fn(), monthly: vi.fn(), reserve: vi.fn(), release: vi.fn(),
}));
vi.mock("@/lib/whatsapp/intent", () => ({ understand }));
vi.mock("@/lib/ai/consent", () => ({ hasAiDataSharingConsent: consent }));
vi.mock("@/lib/billing/quota", () => ({
  billingEntitlementsEnabled: monthly, reserveMonthlyUsage: reserve, releaseMonthlyUsage: release,
}));
const id = "697bb303-44ff-499a-8fd1-3981f8d45751";
const config = { key: "a".repeat(64), phoneId: "1", number: "", version: "", access: "", verify: "", secret: "" };
const job = { id: 1, subject: "b".repeat(64), event_key: "c".repeat(64), binding: id, lease: id, received_at: "2026-12-16T12:00:00Z" };
const auth = { actor: id, family: id, scopes: ["tasks.read", "tasks.propose"] };
const input: Inbound = { command: "text", text: "Erinnere mich Freitag an den TÜV", to: "123" };
const ask = (msg = input) => dialog({ rpc } as never, config, job, auth, msg);
const intent = { clearDue: false, action: "create", title: "TÜV", due: "2026-12-18", from: null, through: null, match: null };
const task = { id, title: "TÜV", due_date: intent.due, status: "open" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ORDILO_AGENT_WHATSAPP", "0");
  vi.stubEnv("ORDILO_AGENT_LOOP", "0");
  consent.mockResolvedValue(true);
  understand.mockResolvedValue([intent]);
  rpc.mockImplementation((name, args) => {
    if (name === "wa_prepare") return { data: {
      values: { status: "done" }, ...args.command, title: null, due: null, expires: "2026-12-16T12:15:00Z",
    } };
    if (name === "wa_decide") return { data: { state: args.decision === "confirm" ? "completed" : "rejected" } };
    if (name === "channel_tasks") return { data: { tasks: [task] } };
    return { data: {} };
  });
});

it("previews the stored values and accepts only a contextual signed button without AI", async () => {
  const result = await ask();
  expect(result!.text).toContain("18.12.2026");
  expect(result!.buttons?.map(b => b.title)).toEqual(["Anlegen", "Abbrechen"]);
  expect(rpc.mock.calls.map(([name]) => name)).toEqual(["wa_reserve", "wa_prepare"]);
  const click: Inbound = { ...input, command: "button", button: result!.buttons![0].id, context: "sent", text: "" };
  consent.mockResolvedValue(false);
  rpc.mockClear();
  await ask({ ...input, text: "ja" });
  await ask({ ...click, context: undefined });
  await ask({ ...click, button: click.button!.replace("confirm", "reject") });
  expect(rpc).not.toHaveBeenCalled();
  expect((await ask(click))!.text).toContain("Gespeichert");
  expect(rpc).toHaveBeenCalledWith("wa_decide", expect.objectContaining({
    reply_to: digest(config, "sent", "sent"), source_key: job.event_key, decision: "confirm",
  }));
  expect((await ask({ ...click, button: result!.buttons![1].id }))!.text).toBe("Abgebrochen.");
  expect(understand).toHaveBeenCalledOnce();
});

it("gates free text on consent and both budgets", async () => {
  consent.mockResolvedValueOnce(false);
  await ask();
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValueOnce({ data: { limited: true } });
  await ask();
  monthly.mockReturnValue(true);
  reserve.mockResolvedValueOnce({ allowed: false });
  await ask();
  expect(understand).not.toHaveBeenCalled();
  reserve.mockResolvedValueOnce({ allowed: true });
  understand.mockRejectedValueOnce(new Error());
  await ask();
  expect(release).toHaveBeenCalledOnce();
});

it("asks about ambiguous tasks and encrypts the single follow-up", async () => {
  understand.mockResolvedValue([{ ...intent, action: "complete", title: null, due: null, match: "TÜV" }]);
  rpc.mockResolvedValueOnce({ data: {} }).mockResolvedValueOnce({ data: { tasks: [task, task] } });
  const result = await ask({ ...input, text: "TÜV ist erledigt" });
  expect(result!.text).toContain("Welche Aufgabe");
  expect(result!.buttons).toBeUndefined();
  const [name, args] = rpc.mock.calls[2];
  expect(name).toBe("wa_clarify");
  expect(open(config, "question:" + job.event_key, args.sealed)).toBe("TÜV ist erledigt");
  rpc.mockResolvedValueOnce({ data: { context: args.sealed, source: job.event_key } });
  await ask({ ...input, text: "die am Freitag" });
  expect(understand).toHaveBeenLastCalledWith(id, job.received_at, "die am Freitag", "TÜV ist erledigt");
  expect(rpc.mock.calls.at(-1)?.[1].command).toEqual({ action: "tasks.complete", id });
});

it("resolves a date change locally and refuses to guess beyond the first page", async () => {
  understand.mockResolvedValue([{ ...intent, action: "update", title: null, match: "tüv" }]);
  await ask();
  expect(rpc.mock.calls.at(-1)?.[1].command).toEqual({ action: "tasks.update", id, values: { due_date: intent.due } });
  rpc.mockResolvedValueOnce({ data: {} }).mockResolvedValueOnce({ data: { tasks: [task], nextOffset: 100 } });
  expect((await ask())!.buttons).toBeUndefined();
});

it("previews explicit date removal separately from an omitted date", async () => {
  understand.mockResolvedValue([{ ...intent, action: "update", title: null, match: "TÜV", due: null, clearDue: true }]);
  const result = await ask();
  expect(rpc.mock.calls.at(-1)?.[1].command.values).toEqual({ due_date: null });
  expect(result?.text).toContain("Frist entfernen");
});
