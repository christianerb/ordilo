import { expect, it } from "vitest";
import type { FamilyGraph } from "../family-graph";
import { editMemory, memoryCommand } from "../memory";

const graph: FamilyGraph = {
  actor: "user",
  members: [
    { id: "a", linked_user_id: "user", name: "Alex", birthdate: "1980-12-31" },
    { id: "b", linked_user_id: null, name: "Kim", birthdate: "2016-01-01" },
    { id: "c", linked_user_id: "other", name: "Sam", birthdate: null },
  ],
  edges: [
    { member_id: "b", related_member_id: "a", role: "Tochter" },
    { member_id: "c", related_member_id: null, role: "Sohn" },
    { member_id: "c", related_member_id: "b", role: "Elternteil" },
  ],
};
function ask(q: string, family?: FamilyGraph) {
  return editMemory({ version: 1, notes: ["Kim besucht die Grundschule Nord"] },
    memoryCommand(q)!, new Date("2026-12-31T23:15:00Z"), family).text;
}
it("resolves directed relationships relative to the speaker, never a global label", () => {
  expect(ask("Wie heißen meine Kinder?", graph)).toContain("Kim");
  expect(ask("Wie heißen meine Kinder?", graph)).not.toContain("Sam");
  expect(ask("Wie heißt die Schule meiner Tochter?", graph)).toContain("Nord");
  expect(ask("Wie heißt die Schule meiner Tochter?", { ...graph, actor: "other" })).not.toContain("Nord");
  expect(ask("Wie heißen meine Kinder?", { ...graph, actor: "other" })).toContain("Kim");
  expect(ask("Wie heißen meine Kinder?", { ...graph, actor: "unknown" })).not.toContain("Kim");
});
it("avoids guessing about access, duplicate names and missing dates", () => {
  expect(ask("Wer gehört zu meiner Familie?")).toContain("keine Familienprofile lesen");
  expect(ask("Wer ist das jüngste Familienmitglied?", graph)).toContain("fehlen");
  const duplicate = { ...graph, members: [...graph.members, { ...graph.members[1], id: "d" }] };
  expect(ask("Wann hat Kim Geburtstag?", duplicate)).not.toContain("2016");
  expect(ask("Wie heißt die Schule meiner Tochter?", duplicate)).not.toContain("Nord");
});
it("includes today's birthdays across the Berlin year boundary", () => {
  expect(ask("Wer hat bei uns als Nächstes Geburtstag?", graph)).toContain("01.01.2027 · Kim");
});

it("limits speaker-relative roles to edges targeting the sole linked profile", () => {
  expect(ask("Wer ist Sam bei uns?",graph)).not.toMatch(/Sohn|Elternteil/);
  expect(ask("Wer ist Kim bei uns?",graph)).toContain("Tochter");
  expect(ask("Wer ist Kim bei uns?",{...graph,actor:"missing"})).not.toContain("Tochter");
  const duplicate = [...graph.members,{...graph.members[0],id:"d"}];
  expect(ask("Wer ist Kim bei uns?",{...graph,members:duplicate})).not.toContain("Tochter");
  expect(editMemory({ version:1,notes:[] },{ kind:"family",field:"about",person:"Sam" },new Date(),graph).text).toContain("Elternteil");
});

it("keeps all equally young members", () => {
  const members = graph.members.map(m => ({...m,birthdate:"2001-01-03"}));
  expect(ask("Wer ist das jüngste Familienmitglied?",{...graph,members})).toContain("sind Alex und Kim und Sam");
});
