import { expect, it } from "vitest";
import { resolveReference, type FamilyReference } from "../family-reference";
import { focusFor } from "../family-focus";
import { editMemory } from "../memory";

const state = {
  revision: "a".repeat(64),
  graph: { actor: "owner", edges: [], members: ["Robin","Juno"].map((name,i) => ({
    name, id: String(i), birthdate: i ? "2015-07-23" : "2010-03-16", linked_user_id: null,
  })) },
};
const focus = focusFor({kind:"profiles",query:{type:"birthday",name:"robin"}},[],state,null)!.familyFocus!;
const repeat: FamilyReference = { field: "previous", person: "Juno" };

it.each(["And Juno?", "¿Y Juno?", "E Juno?", "Et Juno ?"])("reuses only the field for %s", text => {
  const cmd = resolveReference(repeat,text,state,[],null,focus);
  const answer = editMemory({version:1,notes:[]},cmd!,new Date(),state.graph);
  expect(answer.text).toContain("23.07.2015");
  expect(answer.text).not.toContain("Robin");
});

it("rejects expired, ambiguous and invented switches", () => {
  expect(resolveReference(repeat,"Juno",state,[],null)).toBeUndefined();
  expect(resolveReference(repeat,"Juno",state,[],"changed",focus)).toBeUndefined();
  expect(resolveReference(repeat,"Juno",{...state,revision:"b".repeat(64)},[],null,focus)).toBeUndefined();
  for (const text of ["Junon","Robin und Juno","Und sie?"])
    expect(resolveReference(repeat,text,state,[],null,focus)).toBeUndefined();
});

it("checks the explicit possessive against known names, including collisions", () => {
  const q = { ...repeat, field:"school" } as const;
  expect(resolveReference(q,"Junos Schule?",state,[],null)).toMatchObject({person:"juno"});
  expect(resolveReference(q,"Ihre Schule?",state,[],null)).toBeUndefined();
  expect(resolveReference(q,"Junos Schule?",state,["Junos ist mein Sohn"],null)).toBeUndefined();
  expect(resolveReference(q,"Junona",state,[],null)).toBeUndefined();
});

it("does not collapse two inflected names to a single subject", () => {
  const request = { ...repeat, field:"school" } as const;
  expect(resolveReference(request,"Robins und Junos Schule?",state,[],null)).toBeUndefined();
  expect(resolveReference(repeat,"Robins Schule und Juno?",state,[],null,focus)).toBeUndefined();
});

it("retains the institution when switching profiles", () => {
  const notes = ["Robin besucht die Kita Ost","Juno besucht die Kita West","Juno besucht die Grundschule Nord"];
  const context = focusFor({kind:"family",field:"school",institution:"kita",person:"Robin"},notes,state,null);
  const command = resolveReference(repeat,"Y Juno?",state,notes,null,context?.familyFocus);
  expect(command).toMatchObject({person:"juno",institution:"kita"});
  const answer = editMemory({version:1,notes},command!,new Date(),state.graph);
  expect(answer.text).toContain("Kita West");
  expect(answer.text).not.toContain("Nord");
});

it("keeps a known subject without a role and carries activity filters locally", () => {
  const role = focusFor({kind:"family",field:"role",person:"Robin"},[],state,null);
  expect(role?.familyFocus?.person).toBe("robin");
  const notes = ["Juno hat montags um 13 Uhr Handball","Juno hat mittwochs um 15 Uhr Judo"];
  const context = focusFor({kind:"family",field:"routine",activity:"judo",person:"Robin"},notes,state,null);
  const command = resolveReference(repeat,"What about Juno?",state,notes,null,context?.familyFocus);
  const answer = editMemory({version:1,notes},command!,new Date(),state.graph);
  expect(answer.text).toContain("Judo");
  expect(answer.text).not.toContain("Handball");
});

it("narrows possessive and English routine reads without carrying a different activity", () => {
  const cmd = resolveReference({person:"Juno",field:"routine", selectors:{activity:"swimming",weekday:5,institution:null}},"What time is Junos swimming on Fridays?",state,[],null);
  expect(cmd).toMatchObject({kind:"family",person:"juno",activity:"schwimmen",day:"freitags"});
});

it("lets the current message override the old school and routine filters", () => {
  const prior = focusFor({ kind:"family", field:"school", person:"Robin", institution:"kita" }, [], state, null);
  const next = resolveReference({...repeat,selectors:{activity:null,weekday:null,institution:"school"}}, "What about Juno’s school?", state, [], null, prior?.familyFocus);
  expect(next).toMatchObject({ person:"juno", institution:"schule" });
  const first = focusFor({ kind:"family", field:"routine", person:"Robin", day:"montags", activity:"tennis" }, [], state, null);
  const second = resolveReference({...repeat,selectors:{activity:"swimming",weekday:null,institution:null}}, "And Juno's swimming?", state, [], null, first?.familyFocus);
  expect(second).toMatchObject({ person:"juno", activity:"schwimmen", day:undefined });
});
