import { expect, it, vi } from "vitest";
import { readTasks } from "../tasks/read";
import type { ActionContext } from "../context";

const summary = {
  id: "660e8400-e29b-41d4-a716-446655440001", title: "TÜV",
  status: "open", due_date: "2026-12-18",
};

function fixture() {
  const row = { ...summary, document_id: "private", assigned_to: "private", description: "private" };
  const query = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    gte: vi.fn().mockReturnThis(), lte: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(), range: vi.fn().mockResolvedValue({ data: [row, row] }),
    maybeSingle: vi.fn().mockResolvedValue({ data: row }),
  };
  const ctx = { client: { from: () => query }, familyId: "family" } as unknown as ActionContext;
  return { ctx, query };
}

it("limits results to the confirmed family rows and strips internal fields", async () => {
  const { ctx, query } = fixture();
  expect(await readTasks(ctx, "tasks.list", { limit: 1, from: summary.due_date }))
    .toEqual({ tasks: [summary], nextOffset: 1 });
  expect(query.eq.mock.calls).toEqual([["family_id", "family"], ["confirmed", true], ["status", "open"]]);
  expect(query.gte).toHaveBeenCalledWith("due_date", summary.due_date);
  expect(query.range).toHaveBeenCalledWith(0, 1);
  expect(await readTasks(ctx, "tasks.get", { id: summary.id })).toEqual({ task: summary });
  expect(query.eq).toHaveBeenLastCalledWith("id", summary.id);
});

it.each([{ family_id: "other" }, { limit: 101 }, { from: "2026-02-30" }])(
  "rejects invalid filters before querying", async input => {
    const { ctx, query } = fixture();
    expect(await readTasks(ctx, "tasks.list", input)).toEqual({ error: "INVALID_INPUT" });
    expect(query.select).not.toHaveBeenCalled();
  },
);
