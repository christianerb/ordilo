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

it("resolves a role to the speaker’s relative and keeps the inverse lookup separate", () => {
  const relative = { field: "relationship", person: null, relative: "partner" } as const;
  expect(resolveFamilyIntent(relative, "Who is my partner?")).toEqual({
    kind: "family", field: "relative", relation: "partner", person: "",
  });
  expect(resolveFamilyIntent({ ...relative, person: "Sasha", relative: null }, "Wie bin ich mit Sasha verwandt?"))
    .toMatchObject({ kind: "family", field: "role", person: "Sasha" });
});

it("distinguishes overlapping profiles from a second independent mention", () => {
  const names = ["ana","ana sofia","sofia"];
  expect(namesOtherPerson("Ana Sofias Schule",names,"ana sofia")).toBe(false);
  expect(namesOtherPerson("Ana und Ana Sofia",names,"ana sofia")).toBe(true);
  expect(namesOtherPerson("Ana Sofia",names,"ana")).toBe(true);
  expect(namesOtherPerson("Hans",["han","hans"],"han")).toBe(true);
});

it("restricts model reads to the requested recurring day, activity and institution", () => {
  const notes = ["Lea hat freitags um 13 Uhr Tennis", "Lea hat montags um 18 Uhr Chor",
    "Lea besucht die Kita Mond", "Lea besucht die Bergschule"];
  function read(text: string, activity: "tennis" | null, weekday: number | null, institution: "school" | "daycare" | null = null) {
    const field = institution ? "school" : "routine";
    const cmd = resolveFamilyIntent({ field, person: "Lea", relative: null, selectors: { activity, weekday, institution } }, text);
    return editMemory({ version: 1, notes }, cmd!).text;
  }
  expect(read("Was ist für Lea jeden Freitag geplant?", null, 5)).not.toContain("Chor");
  expect(read("Wann beginnt bei Lea die Tennisstunde?", "tennis", null)).toContain("13 Uhr");
  expect(read("¿A qué hora empieza el tenis de Lea?", "tennis", null)).not.toContain("18 Uhr");
  expect(read("Hat Lea montags Tennis?", "tennis", 1)).not.toContain("Uhr");
  expect(read("Wie heißt die Kita von Lea?", null, null, "daycare")).toContain("Mond");
  expect(read("Quelle école fréquente Lea ?", null, null, "school")).not.toContain("Mond");
  expect(read("Wann hat Lea Tennis und Chor?", null, null)).toContain("Chor");
});
