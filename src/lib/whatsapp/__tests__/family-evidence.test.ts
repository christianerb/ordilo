import { expect, it, vi } from "vitest";
import { additionalEvidence, nextOccurrence } from "../family-evidence";
import type { Config } from "../config";
import type { createClient } from "@/lib/supabase/admin";

it("checks the next matching Berlin date including today and year boundaries", () => {
  expect(nextOccurrence("mittwochs","2025-12-31")).toBe("2025-12-31");
  expect(nextOccurrence("donnerstags","2025-12-31")).toBe("2026-01-01");
  expect(nextOccurrence("invalid","2025-12-31")).toBeUndefined();
});

it("does not start a search with a mismatched calendar grant", async () => {
  const from = vi.fn();
  const client = { from } as unknown as ReturnType<typeof createClient>;
  const result = await additionalEvidence(client,{} as Config,{ id:1,lease:"x",binding:"unlinked" },
    { actor:"a",family:"f",scopes:["tasks.read"] },"","",{ field:"routine",person:"X",day:"montags" });
  expect(result).toBeUndefined();
  expect(from).not.toHaveBeenCalled();
});
