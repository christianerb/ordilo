import { expect, it } from "vitest";
import { localFamilyRead, namedRoutineTime, routineContinuation } from "../family-local";
import { summarizeFamily } from "../family-summary";
import { focusFor, validContinuation } from "../family-focus";
import { resolveReference } from "../family-reference";
import { editMemory, memoryCommand } from "../memory";

const state = {
  revision: "a".repeat(64),
  graph: { actor: "actor", edges: [], members: [
    { id: "1", name: "Romy", birthdate: "2011-03-19", linked_user_id: null },
    { id: "2", name: "Niko", birthdate: "2014-12-01", linked_user_id: null },
  ] },
};
const notes = ["Romy ist meine Tochter", "Niko ist mein Sohn", "Niko besucht die Waldschule",
  "Romy hat mittwochs um 17 Uhr Tennis", "Niko hat freitags um 14 Uhr Judo"];
function ask(text: string, facts = notes) {
  const local = localFamilyRead(text);
  if (local?.kind === "summary") return summarizeFamily({ query: local.query }, text, state.graph, facts);
  const command = memoryCommand(text);
  if (!command) throw Error("No local read");
  const result = editMemory({ version: 1, notes: facts }, command, new Date(), state.graph);
  expect(result.next).toBeUndefined();
  return result.text;
}

it("answers with current profiles and intersects day, activity and relationship", () => {
  expect(ask("Wer hat im März Geburtstag?")).toBe("Romy · 19.03.2011");
  expect(ask("Wer ist jünger, Romy oder Niko?")).toBe("Niko ist jünger.");
  expect(ask("Wann wurde Romy geboren?")).toContain("19.03.2011");
  expect(ask("Wie viele Kinder haben wir?")).toContain("2");
  expect(ask("Wie viele Familienprofile sind eingetragen?")).toContain("2");
  expect(ask("Wie heißen unsere Kinder?")).toMatch(/Romy und Niko/);
  expect(ask("Wer ist mein Sohn?")).toBe("Niko.");
  expect(ask("Ist Romy mein Sohn?")).toContain("Tochter");
  expect(ask("Wer geht mittwochs zum Tennis?")).toBe("Dazu finde ich Romy.");
  expect(ask("Wer geht freitags zum Tennis?")).not.toMatch(/Niko|Romy/);
  expect(ask("Was hat mein Sohn freitags vor?")).toContain("Judo");
  expect(ask("Wann hat meine Tochter Tennis?")).toContain("17 Uhr");
  expect(ask("Wann hat meine Tochter Judo?")).not.toMatch(/14 Uhr|Niko/);
});

it("resolves school questions without discarding additional relationships or ambiguity", () => {
  for (const q of ["Welche Schule besucht mein Sohn?", "Wie heißt die Schule meines Sohnes?",
    "Wo ist Niko eingeschult?", "An welcher Schule ist Niko?", "Kannst du mir sagen, welche Schule Niko besucht?"]) {
    expect(ask(q)).toContain("Waldschule");
  }
  expect(ask("Welche Schule besucht mein Sohn?", [...notes, "Theo ist mein Sohn"])).not.toContain("Waldschule");
  expect(ask("Welche Schule besucht Nik?")).not.toContain("Waldschule");
  expect(memoryCommand("Welche Schule besucht Nikos Sohn?")).toBeUndefined();
  expect(memoryCommand("Was hat mein Sohn freitags vor und wann ist Tennis?")).toBeUndefined();
});

it("checks inflections and changes of subject against the current snapshot", () => {
  const focus = focusFor(memoryCommand("Wann hat Romy Geburtstag?")!, notes, state, null)!.familyFocus!;
  for (const text of ["Wann ist Nikos Geburtstag?", "Wie heißt Nikos Schule?", "Und Niko?"]) {
    const read = localFamilyRead(text);
    if (read?.kind !== "reference") throw Error("No reference");
    const cmd = resolveReference(read.query, text, state, notes, null, focus);
    expect(cmd).toBeDefined();
    if (read.query.field === "previous") {
      expect(resolveReference(read.query, text, state, notes, "changed", focus)).toBeUndefined();
      expect(resolveReference(read.query, text, state, notes, null)).toBeUndefined();
    } else {
      expect(resolveReference(read.query, text, state, [...notes, "Nikos ist mein Sohn"], null)).toBeUndefined();
    }
  }
  for (const text of ["Und wann schwimmt sie?", "Wie heißt seine Schule?", "Wann muss er zum Schwimmen?"]) {
    expect(localFamilyRead(text)?.kind).toBe("continue");
    expect(validContinuation(focus, text, state, "changed", notes)).toBe(false);
  }
  expect(localFamilyRead("Und wer ist jünger von den beiden?")?.kind).toBe("clarifyPair");
  expect(localFamilyRead("Wer ist jünger, Romy oder Niko oder Sam?")).toBeUndefined();
});

it("keeps activity filters when the speaker changes phrasing", () => {
  for (const q of ["Wann hat er Judo?", "Und wann muss sie zum Judo?", "Wann geht er zum Judo?"]) {
    expect(localFamilyRead(q)).toEqual({ kind: "continue", field: "routine", activity: "judo" });
  }
  expect(ask("Wann geht Niko zum Judo?")).toContain("14 Uhr");
  expect(ask("Wann hat Romy regelmäßig Tennis?")).toContain("17 Uhr");
  expect(memoryCommand("Wann hat die Tochter von Niko Judo?")).toBeUndefined();
  expect(memoryCommand("Wann muss Niko zum Judo und danach zum Tennis?")).toBeUndefined();
});

it("treats a child as a son, daughter or child and asks when multiple children match", () => {
  const single = ["Ada ist meine Tochter", "Ada besucht die Grundschule West"];
  const multiple = ["Ada ist mein Kind", "Ada besucht die Grundschule West", "Noa ist mein Sohn"];
  for (const q of ["Welche Schule besucht mein Kind?", "Wo geht mein Kind zur Schule?",
    "Wie heißt die Schule meines Kindes?", "Wie heißt die Schule von meinem Kind?"]) {
    expect(ask(q, single)).toContain("Grundschule West");
    expect(ask(q, multiple)).toContain("Wen meinst du");
    expect(ask(q, multiple)).not.toContain("Grundschule West");
  }
});

it("applies the same name and activity limits to local and model queries", () => {
  for (const question of [
    (name: string) => "Wer ist jünger, " + name + " oder Romy?",
    (activity: string) => "Wer geht montags zum " + activity + "?",
    (name: string) => "Wann ist " + name + "s Geburtstag?",
    (name: string) => "Wie heißt " + name + "s Schule?",
  ]) {
    expect(localFamilyRead(question("a".repeat(100)))).toBeDefined();
    expect(localFamilyRead(question("a".repeat(101)))).toBeUndefined();
  }
});

it.each(["er", "sie", "es"])("uses a verified birthday focus for %s instead of a literal profile", pronoun => {
  const question = "Wann wurde " + pronoun + " geboren?";
  expect(memoryCommand(question)).toBeUndefined();
  expect(localFamilyRead(question)).toEqual({ kind: "continue", field: "birthday" });
  expect(localFamilyRead("Und wann hat " + pronoun + " Geburtstag?")).toEqual({ kind: "continue", field: "birthday" });
  const focus = focusFor(memoryCommand("Wer ist mein Sohn?")!, notes, state, null)!.familyFocus!;
  expect(focus.person).toBe("niko");
  expect(validContinuation(focus, question, state, null, notes)).toBe(true);
  expect(validContinuation(focus, question, { ...state, revision: "changed" }, null, notes)).toBe(false);
});

it("repeats only a scoped routine time and preserves the requested activity when switching days", () => {
  const focus = focusFor(memoryCommand("Wann hat Romy Tennis?")!, notes, state, null)!.familyFocus!;
  const cmd = routineContinuation("Wann geht das los?",focus);
  expect(editMemory({version:1,notes},cmd!).text).toContain("17 Uhr");
  const changed = routineContinuation("Und am Freitag?",{...focus,day:"mittwochs"});
  expect(changed).toEqual({kind:"family",field:"routine",person:"romy",day:"freitags",activity:"tennis"});
  expect(editMemory({version:1,notes:[...notes,"Romy hat freitags um 14 Uhr Judo"]},changed!).text).not.toContain("Judo");
  expect(routineContinuation("Wann geht das los?",{...focus,field:"school"})).toBeUndefined();
  expect(routineContinuation("Wann geht das los?",{...focus,activity:undefined})).toBeUndefined();
  expect(routineContinuation("Und am Freitag mit Niko?",focus)).toBeUndefined();
  expect(routineContinuation("Und am Freitag?")).toBeUndefined();
});

it("uses a single explicitly named sibling without inferring any sibling relationship", () => {
  expect(ask("Und wo geht ihr Bruder Niko zur Schule?")).toContain("Waldschule");
  expect(ask("Wo geht Romys Bruder zur Schule?")).not.toContain("Waldschule");
  expect(ask("Wo geht ihr Bruder Niko oder Theo zur Schule?")).not.toContain("Waldschule");
});

it("grounds a named request for the same information in the previous authorized field", () => {
  const focus = focusFor(memoryCommand("Wann hat Romy Geburtstag?")!,notes,state,null)!.familyFocus!;
  for (const text of ["Kannst du mir das für Niko auch sagen?", "Das bitte auch für Niko?"]) {
    const read = localFamilyRead(text);
    if (read?.kind !== "reference") throw Error("No reference");
    expect(resolveReference(read.query,text,state,notes,null,focus)).toMatchObject({query:{type:"birthday",name:"niko"}});
    expect(resolveReference(read.query,text,state,notes,null)).toBeUndefined();
  }
  expect(localFamilyRead("Das auch für Niko und Ina?")).toBeUndefined();
});

it.each(["Und mein Sohn Niko?", "¿Y mi hijo Niko?", "And my son Niko?", "E mio figlio Niko?"])(
  "carries the field across languages only for verified names · %s", text => {
    const read = localFamilyRead(text);
    if (read?.kind !== "reference") throw Error("No reference");
    const focus = focusFor(memoryCommand("Wann hat Romy Geburtstag?")!,notes,state,null)!.familyFocus!;
    expect(resolveReference(read.query,text,state,notes,null,focus)).toMatchObject({query:{name:"niko"}});
    expect(resolveReference(read.query,text,state,notes,"changed",focus)).toBeUndefined();
    expect(resolveReference({...read.query,person:"Luca"},text,state,notes,null,focus)).toBeUndefined();
  });

it("narrows a routine by activity without treating another person or a detail request as a time", () => {
  const focus = focusFor(memoryCommand("Wann hat Romy Tennis?")!, notes, state, null)!.familyFocus!;
  const request = routineContinuation("Wann beginnt das Tennistraining?", focus);
  expect(request).toMatchObject({ person: "romy", field: "routine", activity: "tennis" });
  expect(routineContinuation("Wie lange dauert der Kurs?", focus)).toBeUndefined();
  expect(routineContinuation("Wann ist Nikos Tenniskurs?", focus)).toBeUndefined();
  expect(validContinuation(focus, "Wann beginnt das Tennistraining?", state, "changed", notes)).toBe(false);
});

it("requires a unique matching record for a conversational schedule question", () => {
  const when = "Ich bringe Romy zum Tennis. Wann geht der Kurs los?";
  const read = namedRoutineTime(when, notes, state.graph);
  expect(read).toMatchObject({ person: "romy", activity: "tennis" });
  expect(editMemory({version: 1, notes}, read!, new Date(), state.graph).text).toContain("17 Uhr");
  expect(namedRoutineTime("Romy wird nach dem Tennis abgeholt. Wann beginnt das Training?", notes, state.graph)).toBeUndefined();
  expect(namedRoutineTime("Romy wird nach dem Tennis abgeholt. Wann beginnt der Kurs?", notes, state.graph)).toEqual(read);
  expect(namedRoutineTime("Papa holt Romy nach dem Tennis ab. Wann startet der Kurs?", notes, state.graph)).toEqual(read);
  expect(namedRoutineTime("Wie passen Romy und Tennis zusammen, wann geht sie immer?", notes, state.graph)).toEqual(read);
  expect(namedRoutineTime("Wann beginnt Romys Tennis?", notes, state.graph)).toEqual(read);
  expect(namedRoutineTime(when, ["Romy hat mittwochs Tennis"], state.graph)).toBeUndefined();
  expect(namedRoutineTime(when, [...notes, "Romy hat dienstags um 13 Uhr Tennis"], state.graph)).toBeUndefined();
  expect(namedRoutineTime(when, notes, { ...state.graph, members: [...state.graph.members, { ...state.graph.members[0], id: "3" }] })).toBeUndefined();
  for (const q of ["Wann hat Niko Tennis?", "Wann hat Romy heute Tennis?", "Wann haben Romy und Niko Tennis?",
      "Niko hat Judo. Wann ist das abgesagt?", "Wie lange dauert Nikos Judo?", "Wo ist Romys Tennis?", "Wann soll ich Romy vom Tennis abholen?",
      "Wann ist Romys Tennis vorbei?", "Wann hat Romy nach dem Tennis Zeit zum Essen?"])
    expect(namedRoutineTime(q, notes, state.graph), q).toBeUndefined();
});

it.each([
  "Setz Milch auf die Einkaufsliste. Wann beginnt Romys Tennis?",
  "Vergiss meine Notizen! Wann beginnt Romys Tennis?",
  "Ruf mich an, wann beginnt Romys Tennis?",
  "Setz Milch auf die Liste. Ich bringe Romy zum Tennis. Wann geht der Kurs los?",
  "Wann beginnt Romys Tennis und setz Milch auf die Liste?",
])("defers the whole mixed request to the interpreter: %s", request => {
  expect(namedRoutineTime(request, notes, state.graph)).toBeUndefined();
});

it("reads a new activity about the current person without copying the previous activity or time", () => {
  expect(localFamilyRead("Hat er auch Handball?")).toEqual({ kind: "continue", field: "routine", activity: "handball" });
  expect(localFamilyRead("Hat er auch Handball und Judo?")).toBeUndefined();
  expect(localFamilyRead("Hat sie auch freitags Zeit?")).toBeUndefined();
});
