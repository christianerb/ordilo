import { routinesForDay } from "../briefing";
import { expect, it } from "vitest";
import { publicProfile } from "../conversation";
import { editMemory, type MemoryCommand, memoryCommand, type Memory } from "../memory";

const state: Memory = { version: 1, notes: ["Hanna ist meine Tochter", "Hannah ist meine Schwester",
  "Hanna besucht die Grundschule Nord", "Hanna hat donnerstags um 15 Uhr Schwimmen"] };
const ask = (text: MemoryCommand) => editMemory(state,text);

it("uses exact people and distinguishes family facts locally", () => {
  expect(ask({kind: "family", field: "role", person: "hanna"}).text).toContain("Tochter");
  expect(ask({kind: "family", field: "role", person: "hanna"}).text).not.toContain("Schwester");
  expect(ask({kind: "family", field: "school", institution: "schule", person: "hanna"}).text).toContain("Grundschule Nord");
  expect(ask({kind: "family", field: "routine", person: "hanna", activity: "schwimmen"}).text).toContain("15 Uhr");
  expect(routinesForDay(state.notes,"2026-12-17")).toEqual([state.notes[3]]);
  expect(routinesForDay(state.notes,"2026-12-18")).toEqual([]);
  expect(ask({kind: "family", field: "routine", person: "hanna", activity: "tennis"}).text).toContain("weiß ich nicht");
  expect(ask({kind: "family", field: "routine", person: "hanna", activity: "tennis"}).text).toContain("Ob und wann Tennis für Hanna");
  expect(ask({kind: "family", field: "routine", person: "hanna", activity: "schwimmen"}).next).toBeUndefined();
  expect(memoryCommand("Wer ist Mozart?")).toBeUndefined();
  expect(JSON.stringify(publicProfile(state))).not.toMatch(/Hanna|Grundschule|Schwimmen/);
});

it("asks about conflicting facts rather than picking one", () => {
  const notes = [...state.notes,"Hanna besucht das Gymnasium West"];
  expect(editMemory({ ...state, notes },{kind: "family", field: "school", institution: "schule", person: "hanna"}).text).toContain("Welche stimmt");
});

it("names the missing detail and only requests evidence for a unique profile", () => {
  const member = { id:"m", name:"Rika", birthdate:null, linked_user_id:null };
  const graph = { actor:"speaker", members:[member], edges:[] };
  const read = (text:MemoryCommand, members = graph.members) =>
    editMemory(state,text,new Date(),{...graph,members});
  const school = read({kind: "family", field: "school", institution: "schule", person: "rika"});
  expect(school.text).toMatch(/Schule.*Rika/);
  expect(school.gap).toMatchObject({person:"Rika",field:"school"});
  expect(read({kind: "family", field: "routine", person: "rika", day: "montags"}).text).toMatch(/montags.*Rika/i);
  expect(read({kind: "family", field: "school", institution: "schule", person: "rika"},[member,{...member,id:"b"}]).gap).toBeUndefined();
  expect(read({kind: "family", field: "routine", person: "hanna", activity: "schwimmen"}).gap).toBeUndefined();
});

it("keeps the speaker perspective and distinguishes institutions", () => {
  expect(ask({kind: "family", field: "role", person: "hanna"}).text).toBe("Hanna ist deine Tochter.");
  const answer = ask({kind: "family", field: "school", institution: "kita", person: "hanna"});
  expect(answer.text).toContain("Kita");
  expect(answer.text).not.toContain("Grundschule");
});
