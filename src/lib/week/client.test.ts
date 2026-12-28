// @vitest-environment node
import { it, expect, vi } from "vitest";
import { WeekClient, initial } from "../../../packages/week-client/src";

const week = {
  start: "2026-03-23",
  revision: "r",
  legacy: null,
  cart: {
    list: [
      { name: "Reis", ticket: "a".repeat(64) },
      { name: "Salz", ticket: "b".repeat(64) },
    ],
  },
};
function setup() {
  const saved = new Map<string, string>();
  const request = vi.fn().mockResolvedValue(Response.json(week));
  let state = initial<typeof week>();
  function client(actor: string) {
    return new WeekClient<typeof week>({
      actor,
      family: "family",
      uuid: () => crypto.randomUUID(),
      request,
      load: async (k) => saved.get(k) ?? null,
      persist: async (k, v) => {
        if (v) saved.set(k, v);
        else saved.delete(k);
      },
      render: (s) => {
        state = s;
      },
    });
  }
  return { request, client, saved, read: () => state };
}
it("replays offline checkmarks on reconnect with the same operation key even if a response was lost", async () => {
  const { client, request, saved, read } = setup();
  const a = client("first");
  await a.start();
  for (const item of week.cart.list) await a.check(item.ticket, false);
  expect(read().pending).toHaveLength(2);
  expect([...saved.values()].join("")).not.toMatch(/Reis|Salz/);
  const op = JSON.parse([...saved.values()][0]);
  a.dispose();
  request.mockResolvedValueOnce(Response.json(week));
  const b = client("second");
  await b.start();
  expect(read().pending).toHaveLength(0);
  b.dispose();
  const again = client("first");
  request.mockRejectedValueOnce(new Error());
  await again.start();
  expect(read().pending).toHaveLength(2);
  request.mockResolvedValueOnce(Response.json({ ...week, revision: "s", cart: { list: [] } }));
  await again.refresh();
  expect(JSON.parse(request.mock.lastCall?.[1].body)).toEqual(op);
  expect(read().week?.revision).toBe("s");
  expect(saved.size).toBe(0);
});
it("never resubmits changed items on conflict and clears revoked data", async () => {
  const { request, read, client, saved } = setup();
  const c = client("first");
  await c.start();
  request
    .mockResolvedValueOnce(Response.json({ error: "stale" }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ ...week, revision: "s" }));
  await c.check(week.cart.list[0].ticket, true);
  await vi.waitFor(() => expect(read().week?.revision).toBe("s"));
  expect(read().notice).toContain("geändert");
  expect(saved.size).toBe(0);
  request.mockResolvedValueOnce(Response.json({ error: "Gesperrt" }, { status: 403 }));
  await c.refresh();
  expect(read().week).toBeNull();
});
it("allows offline deselection and never applies a late result after switching family", async () => {
  const { request, read, client, saved } = setup();
  const c = client("first");
  await c.start();
  await c.check(week.cart.list[0].ticket, false);
  await c.check(week.cart.list[0].ticket, false);
  expect(saved.size).toBe(0);
  request.mockResolvedValueOnce(Response.json({ ...week, revision: "late" }));
  const result = c.refresh();
  c.dispose();
  await result;
  expect(read().week?.revision).toBe("r");
});
it("ignores an older read that arrives after a family edit has completed", async () => {
  const { request, read, client } = setup();
  const c = client("parent");
  await c.start();
  let resolve!: (response: Response) => void;
  request.mockReturnValueOnce(
    new Promise<Response>((done) => {
      resolve = done;
    }),
  );
  const slow = c.refresh();
  request.mockResolvedValueOnce(Response.json({ ...week, revision: "new" }));
  await c.change({ type: "fill" });
  resolve(Response.json(week));
  await slow;
  expect(read().week?.revision).toBe("new");
});
it("remembers the last requested week while polling and ignores untargeted refreshes", async () => {
  const { request, read, client } = setup();
  const c = client("parent");
  await c.start();
  let resolve!: (response: Response) => void;
  request.mockReturnValueOnce(
    new Promise<Response>((done) => {
      resolve = done;
    }),
  );
  const slow = c.refresh();
  await c.refresh("2026-03-16");
  await c.refresh("2026-03-30");
  await c.refresh();
  request.mockResolvedValueOnce(Response.json({ ...week, start: "2026-03-30" }));
  resolve(Response.json(week));
  await slow;
  await vi.waitFor(() => expect(read().week?.start).toBe("2026-03-30"));
  expect(request.mock.lastCall?.[0]).toContain("start=2026-03-30");
  expect(request).toHaveBeenCalledTimes(3);
});
