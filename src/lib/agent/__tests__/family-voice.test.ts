import { expect, it } from "vitest";
import { familyVoice } from "@/lib/ai/evals/family-voice";
import { familyAnswer } from "../family-context";

it("detects repeated boilerplate without retaining the replies", () => {
  const answer = "Dazu habe ich keine passende Familiennotiz.";
  const rows = ["a","b","c","Zugriff"].map(group => ({group,answer}));
  expect(familyVoice(rows)).toEqual({cases:4,crossTopic:1,longestRun:3,interrogations:0});
  expect(familyVoice(rows.map(row => ({...row, answer:"Alex."}))).longestRun).toBe(0);
});

it("names the gap with a single useful question at most", () => {
  const graph = {actor:"me",edges:[],members:[{name:"Nika",id:"a",birthdate:null,linked_user_id:null}]};
  const rows = (["role","school","routine"] as const).map(field => ({
    group:field,answer:familyAnswer([],{kind:"family",field,person:"Nika"},graph),
  }));
  for (const {answer} of rows) expect(answer).toContain("Nika");
  expect(familyVoice(rows)).toEqual({cases:3,crossTopic:0,longestRun:1,interrogations:0});
});
