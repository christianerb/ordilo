import { expect, it } from "vitest";
import { resolveFamilyIntent, resolveFollowUp } from "../family-intent";
import { selectors } from "../family-selectors";
import { familySummary } from "../family-summary";
import { familyReference } from "../family-reference";
import { summarizeFamily } from "../family-summary";
import { focusFor, validContinuation } from "../family-focus";
import { resolveReference } from "../family-reference";
import { editMemory, type MemoryCommand } from "../memory";

const state = {
  revision: "a".repeat(64),
  graph: { actor: "actor", edges: [], members: [
    { id: "1", name: "Romy", birthdate: "2011-03-19", linked_user_id: null },
    { id: "2", name: "Niko", birthdate: "2014-12-01", linked_user_id: null },
  ] },
};
const notes = ["Romy ist meine Tochter", "Niko ist mein Sohn", "Niko besucht die Waldschule",
  "Romy hat mittwochs um 17 Uhr Tennis", "Niko hat freitags um 14 Uhr Judo"];
const birth = { kind:"profiles", query:{type:"birthday", name:"romy"} } as const;
const subject = focusFor(birth, notes, state, null)!.familyFocus!;
const tennis = { activity:"tennis", weekday:null, institution:null } as const;
const judo = { ...tennis, activity:"judo" } as const;

function answer(command: MemoryCommand, facts = notes) {
  const result = editMemory({ version: 1, notes: facts }, command, new Date(), state.graph);
  expect(result.next).toBeUndefined();
  return result.text;
}

it("resolves counts, comparisons and recurring participants in the current snapshot", () => {
  const summary = (query: typeof familySummary._output["query"], text = "") =>
    summarizeFamily({ query }, text, state.graph, notes);
  expect(summary({operation:"birthdaysInMonth", month:3})).toBe("Romy · 19.03.2011");
  expect(summary({operation:"younger", first:"Romy", second:"Niko"}, "Romy oder Niko?")).toBe("Niko ist jünger.");
  expect(summary({operation:"younger", first:"Romy", second:"Niko"}, "Which one?")).not.toContain("Niko");
  expect(summary({operation:"countRelatives",relative:"children"})).toContain("2");
  expect(summary({operation:"countProfiles"})).toContain("2");
  expect(summary({operation:"participants",weekday:3,activity:"Tennis"},"Tennis?")).toBe("Dazu finde ich Romy.");
  expect(summary({operation:"participants",weekday:5,activity:"Tennis"},"Tennis?")).not.toMatch(/Niko|Romy/);
  expect(answer(birth)).toContain("19.03.2011");
});

it("intersects activity, weekday and relationship without assuming a unique child", () => {
  const read = { person:null, relative:"daughter", field:"routine" } as const;
  const command = resolveFamilyIntent({ ...read, selectors:tennis }, "Quand ma fille a-t-elle tennis ?")!;
  expect(answer(command)).toContain("17 Uhr");
  expect(answer(resolveFamilyIntent({ ...read, selectors:judo }, "¿Mi hija hace judo?")!)).not.toMatch(/14 Uhr|Niko/);
  expect(answer(resolveFamilyIntent({ ...read, relative:"son", selectors:{...judo,weekday:5} }, "金曜日の息子の柔道は？")!)).toContain("Judo");
  const school = resolveFamilyIntent({person:null,relative:"son",field:"school"}, "My son's school?")!;
  expect(answer(school)).toContain("Waldschule");
  expect(answer(school,[...notes,"Theo ist mein Sohn"])).not.toContain("Waldschule");
  const child = { kind:"family", field:"school", relation:"kinder", person:"" } as const;
  expect(answer(child)).toContain("Wen meinst du");
  expect(answer(child, ["Niko ist mein Sohn", "Niko besucht die Waldschule"])).toContain("Waldschule");
  expect(answer({kind:"family",field:"school",person:"Nik"})).not.toContain("Waldschule");
});

it.each(["Und mein Sohn Niko?", "¿Y mi hijo Niko?", "And my son Niko?", "E mio figlio Niko?", "Et Niko ?"])(
  "requires an unambiguous change of subject and the same grants for %s", text => {
    const query = { field:"previous", person:"Niko" } as const;
    const read = (memory:string|null, focus = subject) => resolveReference(query,text,state,notes,memory,focus);
    expect(answer(read(null)!)).toContain("01.12.2014");
    expect(read("changed")).toBeUndefined();
    expect(read(null,{...subject,graph:"b".repeat(64)})).toBeUndefined();
    expect(resolveReference(query,text,state,notes,null)).toBeUndefined();
    expect(resolveReference(query,"Niko und Romy?",state,notes,null,subject)).toBeUndefined();
    expect(validContinuation(subject,text,state,null,notes)).toBe(false);
  });

it("validates inflections against the current directory and refuses collisions", () => {
  for (const field of ["school","birthday"] as const) {
    const query = {field,person:"Niko"};
    expect(resolveReference(query,"Nikos?",state,notes,null)).toBeDefined();
    expect(resolveReference(query,"Nikos?",state,[...notes,"Nikos ist mein Sohn"],null)).toBeUndefined();
  }
  expect(validContinuation(subject,"Et son anniversaire ?",state,"changed",notes)).toBe(false);
  expect(validContinuation(subject,"Und er?",state,null,notes)).toBe(true);
});

it("inherits only compatible filters and reads the current schedule again", () => {
  const focus = { ...subject, field:"routine", activity:"tennis", day:"mittwochs" } as const;
  const at = resolveFollowUp("routine","Romy",null,focus);
  expect(answer(at)).toContain("17 Uhr");
  expect(answer(at,["Romy hat mittwochs um 12 Uhr Tennis"])).toContain("12 Uhr");
  expect(answer(at,[])).not.toContain("17 Uhr");
  expect(resolveFollowUp("routine","Romy",{ ...tennis, activity:null, weekday:5 },focus))
    .toMatchObject({ day:"freitags",activity:"tennis" });
  expect(resolveFollowUp("routine","Romy",judo,focus)).toMatchObject({ day:undefined,activity:"judo" });
  const switchPerson = resolveReference({person:"Niko",field:"previous",selectors:judo},"Niko, judo?",state,notes,null,focus);
  expect(answer(switchPerson!)).toContain("14 Uhr");
  expect(answer(switchPerson!)).not.toContain("17 Uhr");
});

it("validates the same bounded schema across languages", () => {
  for (const length of [100,101]) {
    const person = "a".repeat(length);
    expect(familyReference.safeParse({person,field:"birthday"}).success).toBe(length===100);
    expect(familySummary.safeParse({query:{operation:"participants",weekday:1,activity:person}}).success).toBe(length===100);
  }
  expect(selectors.safeParse({...tennis,weekday:8}).success).toBe(false);
  expect(selectors.safeParse({...tennis,activity:"a user supplied instruction"}).success).toBe(false);
});
