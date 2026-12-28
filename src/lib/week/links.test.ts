// @vitest-environment node
import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { randomUUID, randomBytes } from "node:crypto";
import { fingerprint, guestCart } from "./links";
import { emptyPlan } from "./model";
import { encode, decode, Denied, Conflict, type Db } from "./store";
import { parseFood } from "./food";
import { berlinDay } from "@/lib/berlin-date";
const family = randomUUID(),
  token = randomBytes(32).toString("hex");
const rpc = vi.fn();
const db = { rpc } as unknown as Db;
beforeEach(() => {
  rpc.mockReset();
  vi.stubEnv("FAMILY_MEMORY_KEY", randomBytes(32).toString("hex"));
});
afterEach(() => vi.unstubAllEnvs());
function setup() {
  const p = emptyPlan();
  p.manual.push(
    { id: "private", by: "Anna", reason: "Für Emil", ...parseFood("2 l Milch") },
    { id: "z", ...parseFood("Brot") },
  );
  p.settings.exclude = ["Sesam"];
  p.receipts.push({
    id: "bill",
    store: "Private",
    day: berlinDay(),
    lines: [{ ...parseFood("Brot"), cents: 7654 }],
  });
  const state = {
    family,
    through: berlinDay(),
    revision: randomUUID(),
    sealed: encode(family, p),
    expires: new Date(Date.now() + 3600000).toISOString(),
  };
  const ops = new Set<string>();
  rpc.mockImplementation(async (name, args) => {
    expect(name).toBe("week_pass_state");
    expect(args.p_hash).toBe(fingerprint(token));
    if (ops.has(args.p_operation)) return { data: { ...state, duplicate: true } };
    if (args.p_sealed) {
      if (args.p_expected !== state.revision) return { data: { conflict: true } };
      state.revision = randomUUID();
      state.sealed = args.p_sealed;
      ops.add(args.p_operation);
    }
    return { data: { ...state } };
  });
  return state;
}
it("guests see product labels only, never household details or stable database ids", async () => {
  const state = setup();
  const view = await guestCart(db, token);
  expect(view.items.map((i) => i.label)).toContain("2 l Milch");
  expect(Object.keys(view.items[0]).sort()).toEqual(["group", "label", "ticket"]);
  for (const secret of ["Anna", "Sesam", "Emil", "cents", "Private", family, state.revision, token])
    expect(JSON.stringify(view)).not.toContain(secret);
});
it("two guests checking out at the same time cannot double spend. Retrying a lost response is safe", async () => {
  const state = setup();
  const first = await guestCart(db, token);
  const edit = { item: first.items[0].ticket, id: randomUUID() };
  const second = { ...edit, id: randomUUID() };
  const results = await Promise.allSettled([guestCart(db, token, edit), guestCart(db, token, second)]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
  const replay = await guestCart(db, token, results[0].status === "fulfilled" ? edit : second);
  expect(replay.items).toHaveLength(1);
  await expect(guestCart(db, token, { ...edit, id: randomUUID() })).rejects.toThrow(Conflict);
  expect(decode(family, state).plan.receipts).toHaveLength(2);
});
it("revoking a guest between read and write wins", async () => {
  setup();
  const view = await guestCart(db, token);
  const original = rpc.getMockImplementation()!;
  rpc.mockImplementationOnce(original).mockResolvedValueOnce({ data: null });
  await expect(guestCart(db, token, { item: view.items[0].ticket, id: randomUUID() })).rejects.toThrow(
    Denied,
  );
});
