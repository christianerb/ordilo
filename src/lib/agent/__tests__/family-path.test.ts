import { expect, it } from "vitest";
import { resolveSubject, familyPath } from "../family-path";
import type { FamilyGraph } from "../family-graph";

const graph: FamilyGraph = {
  actor: "me",
  members: ["Robin","Toni","Alex","Kim"].map((name,i) => ({
    name, id: String(i), birthdate: null, linked_user_id: i ? null : "me",
  })),
  edges: [
    { member_id: "0", related_member_id: "1", role: "Partnerin" },
    { member_id: "1", related_member_id: "2", role: "Vater" },
    { member_id: "3", related_member_id: "2", role: "Schwester" },
  ],
};

it("uses the directed edges, including safe inverses, without guessing gender or parentage", () => {
  expect(resolveSubject(graph,{ anchor: null, steps: ["partner","children","sister"] },"")?.name).toBe("Kim");
  expect(resolveSubject(graph,{ anchor: "Alex", steps: ["parents"] },"¿Quiénes son los padres de Alex?")?.name).toBe("Toni");
  expect(resolveSubject(graph,{ anchor: null, steps: ["partner","daughter"] },"")).toBeUndefined();
  expect(resolveSubject(graph,{ anchor: null, steps: ["children"] },"")).toBeUndefined();
  expect(resolveSubject(graph,{ anchor: "Alex", steps: ["parents"] },"Alexandra")).toBeUndefined();
});

it("rejects ambiguous intermediate steps, duplicates, dangling edges and cycles", () => {
  const request = familyPath.parse({ anchor: null, steps: ["partner","children"], field: "birthday" });
  for (const id of ["3","unknown"]) {
    expect(resolveSubject({ ...graph, edges: [...graph.edges,
      { member_id: id, related_member_id: "0", role: "Partner" }] },request,"")).toBeUndefined();
  }
  expect(resolveSubject({ ...graph, members: [...graph.members,{ ...graph.members[2],id:"4" }] },request,"")).toBeUndefined();
  expect(resolveSubject(graph,{ anchor: null, steps: ["partner","partner"] },"")).toBeUndefined();
  expect(familyPath.safeParse({ ...request, steps: Array(4).fill("parents") }).success).toBe(false);
});

it("rejects conflicting names in a path or a document subject", () => {
  expect(resolveSubject(graph,{anchor:null,steps:["partner"]},"Was steht in Kims Brief?")).toBeUndefined();
  expect(resolveSubject(graph,{anchor:"Toni",steps:[]},"Toni und Kim")).toBeUndefined();
});

it("accepts a unique inflected path anchor and rejects a competing exact profile", () => {
  const request = familyPath.parse({ anchor:"Toni", steps:["children"], field:"school" });
  const current = "Wo geht Tonis Kind zur Schule?";
  expect(resolveSubject(graph,request,current)?.name).toBe("Alex");
  const members = [...graph.members,{ ...graph.members[1],id:"4",name:"Tonis" }];
  expect(resolveSubject({ ...graph,members },request,current)).toBeUndefined();
  expect(resolveSubject(graph,{ anchor:"Toni", steps:["children"] },current)).toBeUndefined();
});
