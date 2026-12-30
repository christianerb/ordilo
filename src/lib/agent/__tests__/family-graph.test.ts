import { expect, it } from "vitest";
import type { FamilyGraph } from "../family-graph";
import { editMemory, type MemoryCommand, memoryCommand } from "../memory";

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
function ask(q: MemoryCommand, family?: FamilyGraph) {
  return editMemory({ version: 1, notes: ["Kim besucht die Grundschule Nord"] },
    q, new Date("2026-12-31T23:15:00Z"), family).text;
}
it("resolves directed relationships relative to the speaker, never a global label", () => {
  expect(ask({kind: "family", field: "relative", person: "", relation: "kinder"}, graph)).toContain("Kim");
  expect(ask({kind: "family", field: "relative", person: "", relation: "kinder"}, graph)).not.toContain("Sam");
  expect(ask({kind: "family", field: "school", person: "", relation: "tochter"}, graph)).toContain("Nord");
  expect(ask({kind: "family", field: "school", person: "", relation: "tochter"}, { ...graph, actor: "other" })).not.toContain("Nord");
  expect(ask({kind: "family", field: "relative", person: "", relation: "kinder"}, { ...graph, actor: "other" })).toContain("Kim");
  expect(ask({kind: "family", field: "relative", person: "", relation: "kinder"}, { ...graph, actor: "unknown" })).not.toContain("Kim");
});
it("avoids guessing about access, duplicate names and missing dates", () => {
  expect(ask({kind: "profiles", query: {type: "list"}})).toContain("keine Familienprofile lesen");
  expect(ask({kind: "profiles", query: {type: "youngest"}}, graph)).toContain("fehlen");
  const duplicate = { ...graph, members: [...graph.members, { ...graph.members[1], id: "d" }] };
  expect(ask({kind: "profiles", query: {type: "birthday", name: "kim"}}, duplicate)).not.toContain("2016");
  expect(ask({kind: "family", field: "school", person: "", relation: "tochter"}, duplicate)).not.toContain("Nord");
});
it("includes today's birthdays across the Berlin year boundary", () => {
  expect(ask({kind: "profiles", query: {type: "next"}}, graph)).toContain("01.01.2027 · Kim");
});

it("limits speaker-relative roles to edges targeting the sole linked profile", () => {
  expect(ask({kind: "family", field: "role", person: "sam"},graph)).not.toMatch(/Sohn|Elternteil/);
  expect(ask({kind: "family", field: "role", person: "kim"},graph)).toContain("Tochter");
  expect(ask({kind: "family", field: "role", person: "kim"},{...graph,actor:"missing"})).not.toContain("Tochter");
  const duplicate = [...graph.members,{...graph.members[0],id:"d"}];
  expect(ask({kind: "family", field: "role", person: "kim"},{...graph,members:duplicate})).not.toContain("Tochter");
  expect(editMemory({ version:1,notes:[] },{ kind:"family",field:"about",person:"Sam" },new Date(),graph).text).toContain("Elternteil");
});

it("keeps all equally young members", () => {
  const members = graph.members.map(m => ({...m,birthdate:"2001-01-03"}));
  expect(ask({kind: "profiles", query: {type: "youngest"}},{...graph,members})).toContain("sind Alex und Kim und Sam");
});

it("computes age locally on the Berlin date and withholds unknown and ambiguous birthdays", () => {
  const query: MemoryCommand = {kind: "profiles", query: {type: "age", name: "kim"}};
  const read = (time: string, family = graph) =>
    editMemory({ version: 1, notes: [] }, query, new Date(time), family).text;
  expect(read("2026-12-31T22:59:59Z")).toBe("Kim ist 10 Jahre alt.");
  expect(read("2026-12-31T23:00:00Z")).toBe("Kim ist 11 Jahre alt.");
  expect(read("2015-12-01T10:00:00Z")).not.toMatch(/\d/);
  const namesake = { ...graph.members[1], id: "another" };
  expect(read("2026-12-01T10:00:00Z", { ...graph, members: [...graph.members, namesake] })).not.toMatch(/\d/);
  expect(memoryCommand("Wie alt ist sie?")).toBeUndefined();
  expect(memoryCommand("Wie alt ist Kim im März?")).toBeUndefined();
});
