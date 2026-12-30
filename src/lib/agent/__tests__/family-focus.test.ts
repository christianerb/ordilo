import { expect, it } from "vitest";
import { focusFor, validContinuation, unresolvedSubject } from "../family-focus";
import { editMemory, type MemoryCommand } from "../memory";
import type { FamilyGraph } from "../family-graph";
import { references } from "../contracts";

const graph: FamilyGraph = {
  members: [{ name: "Rin", id: "1", linked_user_id: "u", birthdate: null },
    { name: "Ava", id: "2", linked_user_id: null, birthdate: "2016-01-02" }],
  edges: [{ member_id: "2", related_member_id: "1", role: "Tochter" }], actor: "u",
};
const notes = ["Ava besucht die Grundschule West"];
function focus(q: MemoryCommand, data = notes, g = graph) {
  return focusFor(q,data,{graph:g,revision:"a".repeat(64)},null);
}

it("binds relational and named questions to the same person without retaining note contents", () => {
  const subject = focus({kind: "profiles", query: {type: "birthday", name: "ava"}});
  expect(subject?.familyFocus?.person).toBe("ava");
  expect(focus({kind: "family", field: "relative", person: "", relation: "tochter"})?.familyFocus?.field).toBe("relationship");
  expect(references.parse(subject)).toEqual(subject);
  for (const q of [{kind: "family", field: "relative", person: "", relation: "tochter"},{kind:"lookup",topic:"Ava"}, {kind: "family", field: "school", person: "", relation: "tochter"} ] as const) {
    expect(focus(q)?.familyFocus).toMatchObject({ person: "ava", graph: subject?.familyFocus?.graph, memory: null });
    expect(JSON.stringify(focus(q))).not.toContain("West");
  }
  expect(editMemory({version:1,notes},{kind: "family", field: "school", person: "", relation: "tochter"}, new Date(),graph).text).toContain("West");
});

it("does not pick a person from multiple relatives, duplicate profiles, conflicts or unrelated lookups", () => {
  expect(focus({kind: "family", field: "relative", person: "", relation: "tochter"}, ["Sina ist meine Tochter"])).toBeUndefined();
  expect(focus({kind: "profiles", query: {type: "birthday", name: "ava"}},notes,{...graph,members:[...graph.members,{...graph.members[1],id:"3"}]})).toBeUndefined();
  expect(focus({kind: "family", field: "school", institution: "schule", person: "ava"},[...notes,"Ava besucht das Gymnasium Süd"])).toBeUndefined();
  expect(focus({kind:"lookup",topic:"Ava"},[...notes,"Kai besucht Ava"])).toBeUndefined();
  expect(focus({kind: "profiles", query: {type: "list"}})).toBeUndefined();
  expect(focus({kind: "family", field: "relative", person: "", relation: "tochter"},notes,{...graph,actor:"foreign"})).toBeUndefined();
});

it("rejects stale permissions, changed data and explicit switches of subject", () => {
  const subject = focus({kind: "family", field: "relative", person: "", relation: "tochter"})!.familyFocus!;
  const snapshot = {graph,revision:subject.graph};
  expect(validContinuation(subject,"Which school?",snapshot,null,notes)).toBe(true);
  expect(validContinuation(subject,"Und Rin?",snapshot,null,notes)).toBe(false);
  expect(validContinuation(subject,"Und Rins Schule?",snapshot,null,notes)).toBe(false);
  expect(validContinuation(subject,"Und sie?",undefined,null,notes)).toBe(false);
  expect(validContinuation(subject,"Und sie?",{...snapshot,revision:"changed"},null,notes)).toBe(false);
  expect(validContinuation(subject,"Und sie?",snapshot,"changed",notes)).toBe(false);
});

it("rejects a stale subject when another name occurs in the possessive", () => {
  const subject = focus({kind: "family", field: "relative", person: "", relation: "tochter"})!.familyFocus!;
  const snapshot = { graph, revision:subject.graph };
  expect(validContinuation(subject,"Und Rins Schule?",snapshot,null,notes)).toBe(false);
  expect(validContinuation(subject,"Und Avas und Rins Schule?",snapshot,null,notes)).toBe(false);
});
it("does not inherit a subject across a first-name reference to another profile", () => {
  const subject = focus({kind: "family", field: "relative", person: "", relation: "tochter"})!.familyFocus!;
  const members = [...graph.members,{ ...graph.members[1],id:"3",name:"Kai Sommer" }];
  const snapshot = { graph:{ ...graph,members },revision:subject.graph };
  expect(validContinuation(subject,"Und Kais Schule?",snapshot,null,notes)).toBe(false);
  expect(validContinuation(subject,"And Kai?",snapshot,null,notes)).toBe(false);
  expect(validContinuation(subject,"And her school?",snapshot,null,notes)).toBe(true);
});

it("retains a verified subject after a gap without turning the gap into evidence", () => {
  expect(focus({kind: "family", field: "school", institution: "schule", person: "ava"},[])?.familyFocus).toMatchObject({person:"ava",field:"school"});
  expect(focus({kind:"lookup",topic:"Ava"},[])?.familyFocus?.person).toBe("ava");
  expect(focus({kind: "family", field: "school", institution: "schule", person: "xena"},[])).toBeUndefined();
  expect(focus({kind: "profiles", query: {type: "birthday", name: "rin"}},[])?.familyFocus?.field).toBe("birthday");
});

it("distinguishes an unresolved person from a missing fact or conflicting records", () => {
  const snapshot = {graph,revision:"a".repeat(64)};
  const school = (person:string) => ({kind:"family",field:"school",person} as const);
  expect(unresolvedSubject(school("Malou"),notes,snapshot)).toBe(true);
  expect(unresolvedSubject(school("Rin"),notes,snapshot)).toBe(false);
  expect(unresolvedSubject(school("Ava"),[...notes,"Ava besucht das Gymnasium Süd"],snapshot)).toBe(false);
  expect(unresolvedSubject(school("Lin"),["Lin besucht die Waldschule"],snapshot)).toBe(false);
  expect(unresolvedSubject({kind:"profiles",query:{type:"age",name:"lin"}},["Lin ist mein Sohn"],snapshot)).toBe(true);
  expect(unresolvedSubject(school("Ava"),notes,{...snapshot,
    graph:{...graph,members:[...graph.members,{...graph.members[1],id:"3"}]}})).toBe(true);
});
