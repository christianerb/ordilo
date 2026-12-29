import { expect, it } from "vitest";
import { runConversations } from "@/lib/ai/evals/agent-dialogs";
import type { converse } from "../assistant";

function scripted(skipSwitch = false): typeof converse {
  let index = 0;
  return async ({ allowFamilyFollowUp }) => {
    switch (index++ % 4) {
      case 0: return { familyLanguage: "de", profileForm: undefined, familyIntent: { field: "names", relative: "daughter", person: null } };
      case 2: return skipSwitch ? undefined : { familyLanguage: "de", profileForm: undefined, familyIntent: { field: "birthday", relative: null, person: "Noel" } };
      default: return allowFamilyFollowUp ? { familyLanguage: "de", profileForm: undefined, familyFollowUp: "school", familySelectors: undefined } : undefined;
    }
  };
}

it("resolves each answer from the actual previous subject across all languages", async () => {
  const rows = await runConversations(scripted());
  expect(new Set(rows.map(r => r.id)).size).toBe(16);
  expect(rows.filter(r => r.outcome !== "pass")).toEqual([]);
});

it("does not inject the expected focus when the switch fails", async () => {
  const rows = await runConversations(scripted(true));
  expect(rows.filter(r => r.outcome === "wrong-plan")).toHaveLength(8);
});
