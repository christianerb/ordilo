import { expect, it, vi } from "vitest";
import { completedCount, matchingDays } from "../household-reads";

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

it("returns only matching calendar dates including recurrence exceptions and rejects invented subjects", async () => {
  const row = {title:"Konzert privat",starts_on:"2026-03-03",ends_on:"2026-03-03",recurrence:"weekly",
    recurrence_until:null,recurrence_exceptions:["2026-03-10"]};
  const chain = {select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),lte:vi.fn().mockReturnThis(),
    or:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValue({data:[row,{...row,title:"Andere",recurrence_exceptions:[]}]})};
  const client = {from:()=>chain} as unknown as Parameters<typeof matchingDays>[0];
  const ask = (term:string)=>matchingDays(client,"family","Wann ist das Konzert?",term,"2026-03-01","2026-03-17");
  await expect(ask("Andere")).rejects.toThrow();
  expect(chain.select).not.toHaveBeenCalled();
  expect(await ask("konzert")).toEqual(["2026-03-03","2026-03-17"]);
  expect(chain.eq).toHaveBeenCalledWith("family_id","family");
  const repeat = (term: string) => matchingDays(client, "family", "Im März?", term,
    "2026-03-01", "2026-03-17", "Konzert");
  await expect(repeat("konzert")).resolves.toEqual(["2026-03-03", "2026-03-17"]);
  await expect(repeat("Andere")).rejects.toThrow();
  await expect(repeat("Konz")).rejects.toThrow();
});
