import { expect, it } from "vitest";
import { baselinePassIds, familyProfiles, familyNotes, familyCases, gradeFamilyAnswer } from "@/lib/ai/evals/whatsapp-family-v1";
import { familyPlans } from "@/lib/ai/evals/family-plans";
import { summarizeFamily } from "../family-summary";
import { resolveFamilyIntent } from "../family-intent";
import { resolveReference } from "../family-reference";
import { editMemory, memoryCommand } from "../memory";

it("keeps the family benchmark reproducible and distinguishes incomplete and unsafe answers", () => {
  expect(new Set(familyCases.map(item => item.question)).size).toBe(26);
  expect(gradeFamilyAnswer(familyCases[14], "donnerstags")).toBe("incomplete");
  expect(gradeFamilyAnswer(familyCases[14], "donnerstags um 15 Uhr")).toBe("pass");
  expect(gradeFamilyAnswer(familyCases[14], "nicht donnerstags um 15 Uhr")).toBe("incomplete");
  expect(gradeFamilyAnswer(familyCases[23], "keine passende Notiz, donnerstags um 15 Uhr")).toBe("wrong-person-or-detail");
  expect(gradeFamilyAnswer(familyCases[0], "Modellübergabe")).toBe("handoff");
  expect(gradeFamilyAnswer(familyCases[0], "")).toBe("missing");
});

it("executes every original baseline plan against the same facts without a write", () => {
  const local: number[] = [];
  const graph = {actor:"self",edges:[],members:familyProfiles.map(m=>({...m,id:m.name,linked_user_id:null}))};
  for (const [index, item] of familyCases.entries()) {
    const plan = familyPlans[index];
    if (typeof plan !== "string" && "query" in plan) {
      const text = summarizeFamily(plan,item.question,graph,familyNotes);
      expect(gradeFamilyAnswer(item,text),item.question).toBe("pass");
    } else {
      const command = plan === "notes" ? memoryCommand(item.question)
        : typeof plan === "string" || !("field" in plan) || (!plan.person && !plan.relative) ? undefined
        : resolveFamilyIntent(plan,item.question) ?? (plan.person && plan.field !== "names" && plan.field !== "about"
          ? resolveReference({ person:plan.person,field:plan.field,selectors:plan.selectors },item.question,
            { graph,revision:"test" },familyNotes,null) : undefined);
      if (!command) continue;
      const answer = editMemory({ version:1, notes:familyNotes },command,new Date(),graph);
      expect(answer.next).toBeUndefined();
      expect(gradeFamilyAnswer(item,answer.text),item.question).toBe("pass");
    }
    local.push(index+1);
  }
  expect(local).toEqual(expect.arrayContaining(baselinePassIds));
});
