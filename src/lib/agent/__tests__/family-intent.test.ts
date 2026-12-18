import { expect, it } from "vitest";
import { familyIntent, namesOtherPerson, resolveFamilyIntent } from "../family-intent";
import { editMemory } from "../memory";

it.each(["Wann wurde %s geboren?", "When was %s born?", "¿Cuándo nació %s?", "Quando è nata %s?"])(
  "grounds a structured request in the current message only · %s", template => {
    for (const person of ["Álex", "Jo-Anne", "Mia Rosa"]) {
      const intent = { field: "birthday", person, relative: null } as const;
      const command = resolveFamilyIntent(intent, template.replace("%s",person));
      expect(command).toBeDefined();
      const answer = editMemory({ version: 1, notes: [] }, command!, new Date(), {
        actor: "user", edges: [], members: [{ name: person, id: "p", linked_user_id: null, birthdate: "2001-02-03" }],
      });
      expect(answer.text).toContain("03.02.2001");
      expect(answer.next).toBeUndefined();
      expect(resolveFamilyIntent(intent, template.replace("%s",person+"na"))).toBeUndefined();
    }
  });

it("cannot use an ambiguous subject, model-supplied family ID or write operation", () => {
  const plan = { field: "school", person: "Ari", relative: "son" } as const;
  expect(resolveFamilyIntent(plan,"Ari")).toBeUndefined();
  expect(familyIntent.safeParse({ ...plan, family: "another" }).success).toBe(false);
  expect(familyIntent.safeParse({ ...plan, field: "save" }).success).toBe(false);
  const command = resolveFamilyIntent({ ...plan, person: null }, "¿A qué escuela va mi hijo?");
  expect(editMemory({ version: 1, notes: ["Kai ist mein Sohn", "Kai besucht das Gymnasium West"] },command!).text).toContain("West");
});

it("distinguishes overlapping profiles from a second independent mention", () => {
  const names = ["ana","ana sofia","sofia"];
  expect(namesOtherPerson("Ana Sofias Schule",names,"ana sofia")).toBe(false);
  expect(namesOtherPerson("Ana und Ana Sofia",names,"ana sofia")).toBe(true);
  expect(namesOtherPerson("Ana Sofia",names,"ana")).toBe(true);
  expect(namesOtherPerson("Hans",["han","hans"],"han")).toBe(true);
});
