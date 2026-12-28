import { expect, it, vi } from "vitest";
import { pendingReminders } from "../reminders";

it("returns only confirmed reminder times from this binding and distinguishes errors from empty results", async () => {
  const limit = vi.fn().mockResolvedValueOnce({data:[{send_at:"2027-03-09T14:00:00Z"}]})
    .mockResolvedValueOnce({data:[]}).mockResolvedValueOnce({error:true});
  const chain = {select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),not:vi.fn().mockReturnThis(),
    gt:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis(),limit};
  const client = {from:()=>chain} as unknown as Parameters<typeof pendingReminders>[0];
  const ask = () => pendingReminders(client,"binding","2027-03-09T10:00:00Z");
  expect((await ask()).text).toContain("15:00");
  expect(chain.select).toHaveBeenCalledWith("send_at,ack:wa_jobs!wa_reminders_confirmed_by_fkey!inner()");
  expect(chain.eq).toHaveBeenCalledWith("binding","binding");
  expect(chain.eq).toHaveBeenCalledWith("is_watch",false);
  expect(chain.eq).toHaveBeenCalledWith("ack.phase","sent");
  expect(chain.not).toHaveBeenCalledWith("ack.sent_digest","is",null);
  expect((await ask()).text).toContain("keine");
  expect((await ask()).text).toContain("nicht prüfen");
});
