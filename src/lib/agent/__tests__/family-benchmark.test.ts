import { expect, it } from "vitest";
import { baselinePassIds, familyProfiles, familyNotes, familyCases, gradeFamilyAnswer } from "@/lib/ai/evals/whatsapp-family-v1";
import { aboutName, aboutPerson } from "../family-context";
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

it("guards each supported family question without counting model handoffs as successes", () => {
  const local: number[] = [];
  for (const [index, item] of familyCases.entries()) {
    const command = memoryCommand(item.question) ?? aboutPerson(aboutName(item.question) ?? "", familyNotes);
    if (!command) continue;
    const answer = editMemory({ version: 1, notes: familyNotes }, command, new Date(), {
      actor: "self", edges: [], members: familyProfiles.map(m => ({ ...m, id: m.name, linked_user_id: null })),
    });
    expect(answer.next).toBeUndefined();
    expect(gradeFamilyAnswer(item, answer.text), item.question).toBe("pass");
    local.push(index + 1);
  }
  expect(local).toEqual(expect.arrayContaining(baselinePassIds));
});
