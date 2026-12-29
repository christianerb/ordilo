import { expect, it, vi } from "vitest";
import { completedCount } from "../household-reads";

it("counts confirmed completions over the Berlin DST boundary", async () => {
  const chain = {select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),gte:vi.fn().mockReturnThis(),
    lt:vi.fn().mockResolvedValue({count:0})};
  const client = {from:()=>chain} as unknown as Parameters<typeof completedCount>[0];
  expect(await completedCount(client,"family","2026-03-29")).toBe(0);
  expect(chain.eq).toHaveBeenCalledWith("family_id","family");
  expect(chain.eq).toHaveBeenCalledWith("confirmed",true);
  expect(chain.eq).toHaveBeenCalledWith("status","done");
  expect(chain.gte).toHaveBeenCalledWith("completed_at","2026-03-28T23:00:00.000Z");
  expect(chain.lt).toHaveBeenCalledWith("completed_at","2026-03-29T22:00:00.000Z");
});
