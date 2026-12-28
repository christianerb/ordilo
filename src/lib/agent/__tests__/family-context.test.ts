import { routinesForDay } from "../briefing";
import { expect, it } from "vitest";
import { publicProfile } from "../conversation";
import { editMemory, memoryCommand, type Memory } from "../memory";

const state: Memory = { version: 1, notes: ["Hanna ist meine Tochter", "Hannah ist meine Schwester",
  "Hanna besucht die Grundschule Nord", "Hanna hat donnerstags um 15 Uhr Schwimmen"] };
const ask = (text: string) => editMemory(state,memoryCommand(text)!);

it("uses exact people and distinguishes family facts locally", () => {
  expect(ask("Wer ist Hanna bei uns?").text).toContain("Tochter");
  expect(ask("Wer ist Hanna bei uns?").text).not.toContain("Schwester");
  expect(ask("Welche Schule besucht Hanna?").text).toContain("Grundschule Nord");
  expect(ask("Wann hat Hanna Schwimmen?").text).toContain("15 Uhr");
  expect(routinesForDay(state.notes,"2026-12-17")).toEqual([state.notes[3]]);
  expect(routinesForDay(state.notes,"2026-12-18")).toEqual([]);
  expect(ask("Wann hat Hanna Tennis?").text).toContain("weiß ich nicht");
  expect(ask("Wann hat Hanna Tennis?").text).toContain("Ob und wann Tennis für Hanna");
  expect(ask("Wann hat Hanna Schwimmen?").next).toBeUndefined();
  expect(memoryCommand("Wer ist Mozart?")).toBeUndefined();
  expect(JSON.stringify(publicProfile(state))).not.toMatch(/Hanna|Grundschule|Schwimmen/);
});

it("asks about conflicting facts rather than picking one", () => {
  const notes = [...state.notes,"Hanna besucht das Gymnasium West"];
  expect(editMemory({ ...state, notes },memoryCommand("Welche Schule besucht Hanna?")!).text).toContain("Welche stimmt");
});

it("names the missing detail and only requests evidence for a unique profile", () => {
  const member = { id:"m", name:"Rika", birthdate:null, linked_user_id:null };
  const graph = { actor:"speaker", members:[member], edges:[] };
  const read = (text:string, members = graph.members) =>
    editMemory(state,memoryCommand(text)!,new Date(),{...graph,members});
  const school = read("Welche Schule besucht Rika?");
  expect(school.text).toMatch(/Schule.*Rika/);
  expect(school.gap).toMatchObject({person:"Rika",field:"school"});
  expect(read("Was macht Rika montags?").text).toMatch(/montags.*Rika/i);
  expect(read("Welche Schule besucht Rika?",[member,{...member,id:"b"}]).gap).toBeUndefined();
  expect(read("Wann hat Hanna Schwimmen?").gap).toBeUndefined();
});

it("keeps the speaker perspective and distinguishes institutions", () => {
  expect(ask("Wer ist Hanna bei uns?").text).toBe("Hanna ist deine Tochter.");
  const answer = ask("Welche Kita besucht Hanna?");
  expect(answer.text).toContain("Kita");
  expect(answer.text).not.toContain("Grundschule");
});
