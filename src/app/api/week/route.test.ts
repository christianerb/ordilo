// @vitest-environment node
import { it, beforeEach, afterEach, expect, vi } from "vitest";
import { randomUUID, randomBytes } from "node:crypto";
import { GET, POST } from "./route";
import { parseFood } from "@/lib/week/food";
import { readWeek } from "@/lib/week/store";
import { createClient } from "@/lib/supabase/admin";
const { rpc, from, auth, bearer } = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  auth: vi.fn(),
  bearer: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({ createClient: () => ({ rpc, from }) }));
vi.mock("@/lib/auth/require-user", () => ({ requireUser: auth }));
vi.mock("@/lib/supabase/server", () => ({ getBearerToken: bearer }));
const actor = randomUUID(),
  family = randomUUID();
const origin = "https://ordilo.test",
  url = origin + "/api/week";
const get = () => GET(new Request(url + "?family=" + family + "&start=2026-03-23"));
const body = {
  id: randomUUID(),
  expected: null,
  legacy: null,
  family,
  command: { type: "add", items: [parseFood("1,5 l Milch")] },
};
const post = (input: unknown = body, site = origin) =>
  POST(new Request(url, { method: "POST", headers: { origin: site }, body: JSON.stringify(input) }));
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("FAMILY_MEMORY_KEY", randomBytes(32).toString("hex"));
  auth.mockResolvedValue({ status: null, user: { id: actor } });
  let revision: string | null = null,
    sealed: string | null = null;
  const ops = new Set<string>();
  rpc.mockImplementation(async (name, args) => {
    expect(name).toBe("family_week");
    expect(args).toMatchObject({ p_actor: actor, p_family: family });
    if (args.p_sealed) {
      revision = randomUUID();
      sealed = args.p_sealed;
      ops.add(args.p_operation);
      return { data: { revision } };
    }
    return { data: { revision, sealed, legacy: null, duplicate: ops.has(args.p_operation) } };
  });
  from.mockImplementation((table: string) => {
    const data =
      table === "calendar_events"
        ? [
            {
              id: randomUUID(),
              starts_on: "2026-03-16",
              ends_on: "2026-03-16",
              starts_time: "16:00",
              ends_time: "18:00",
              title: "Training",
              recurrence: "weekly",
              recurrence_until: null,
              recurrence_exceptions: [],
              all_day: false,
            },
          ]
        : [];
    return {
      select() {
        return this;
      },
      eq() {
        return this;
      },
      lte() {
        return this;
      },
      or() {
        return this;
      },
      limit() {
        return this;
      },
      in() {
        return this;
      },
      data,
    };
  });
});
afterEach(() => vi.unstubAllEnvs());
it("projects recurring family events and requires a live family membership before reading", async () => {
  const result = await get();
  expect(result.headers.get("Cache-Control")).toContain("no-store");
  expect((await result.json()).days[0]).toMatchObject({ busy: true, limit: 15 });
  from.mockClear();
  rpc.mockResolvedValueOnce({ data: null });
  expect((await get()).status).toBe(403);
  expect(from).not.toHaveBeenCalled();
});
it("checks cookie origin and bearer access and rejects stale edits without blocking replay", async () => {
  expect((await post(body, "https://other.test")).status).toBe(403);
  expect((await post({ ...body, actor })).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
  bearer.mockResolvedValue("mobile");
  const data = await (await post(body, "")).json();
  expect(data.cart.list[0].amount).toBe(1500);
  expect((await (await post()).json()).revision).toBe(data.revision);
  expect((await post({ ...body, id: randomUUID() })).status).toBe(409);
  const wa = await readWeek(createClient(), { actor, family, channel: { job: 1, claim: randomUUID() } });
  expect(wa.plan.manual.map((i) => i.name)).toEqual(["Milch"]);
  expect(wa.revision).toBe(data.revision);
});
it("keeps unavailable and invalid states private", async () => {
  rpc.mockResolvedValueOnce({ data: { revision: randomUUID(), sealed: "broken" } });
  expect((await get()).status).toBe(503);
  expect(from).not.toHaveBeenCalled();
  auth.mockResolvedValue({ status: 401, json: { error: "Anmeldung fehlt" } });
  expect((await get()).status).toBe(401);
});
it("replays an offline checkout exactly once and rejects mismatched basket tokens", async () => {
  const data = await (await post()).json();
  const row = data.cart.list[0];
  expect(row.ticket).toMatch(/^[a-f0-9]{64}$/);
  const payload = {
    ...body,
    id: randomUUID(),
    expected: data.revision,
    command: { type: "checkout", tickets: [row.ticket] },
  };
  expect(
    (await post({ ...payload, command: { ...payload.command, tickets: ["a".repeat(64)] } })).status,
  ).toBe(409);
  const saved = await (await post(payload)).json();
  expect(saved.cart.list).toHaveLength(0);
  expect((await (await post(payload)).json()).revision).toBe(saved.revision);
  expect((await post({ ...payload, id: randomUUID() })).status).toBe(409);
});

it("keeps a second shopper's offline tap from completing a newly changed quantity", async () => {
  const { WeekClient, initial } = await import("../../../../packages/week-client/src");
  type Week = import("@/lib/week/view").WeekView;
  let webState = initial<Week>(),
    nativeState = initial<Week>();
  const pending = new Map<string, string>();
  function device(mobile: boolean) {
    return new WeekClient<Week>({
      actor,
      family,
      uuid: randomUUID,
      request: async (path, init) => {
        bearer.mockResolvedValue(mobile ? "mobile" : null);
        const req = new Request(origin + path, {
          ...init,
          headers: mobile ? { authorization: "Bearer mobile" } : { origin },
        });
        return init?.method === "POST" ? POST(req) : GET(req);
      },
      load: async (k) => pending.get(k) ?? null,
      persist: async (k, v) => {
        if (v) pending.set(k, v);
        else pending.delete(k);
      },
      render: (s) => {
        if (mobile) nativeState = s;
        else webState = s;
      },
    });
  }
  const web = device(false),
    mobile = device(true);
  await web.start();
  expect(await web.change({ type: "add", items: [parseFood("1 l Milch")] })).toBe(true);
  await mobile.start();
  const old = nativeState.week!.cart.list[0];
  await mobile.check(old.ticket, false);
  expect(pending.size).toBe(1);
  expect(await web.change({ type: "add", items: [parseFood("500 ml Milch")] })).toBe(true);
  expect(webState.week?.cart.list[0].amount).toBe(1500);
  await mobile.refresh();
  await vi.waitFor(() => expect(nativeState.week?.cart.list[0].amount).toBe(1500));
  expect(nativeState.notice).toContain("geändert");
  expect(pending.size).toBe(0);
  await mobile.check(nativeState.week!.cart.list[0].ticket, true);
  await web.refresh();
  expect(webState.week?.cart.list).toHaveLength(0);
  expect(webState.week?.receipts).toHaveLength(1);
  expect(webState.week?.revision).toBe(nativeState.week?.revision);
  web.dispose();
  mobile.dispose();
});
