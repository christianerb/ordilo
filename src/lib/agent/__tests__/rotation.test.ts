// @vitest-environment node
import { expect, it } from "vitest";
import { distribute, rotation, rotationReply } from "../rotation";

const people = ["Jo", "Lou", "Sam"];
const fixed = { day: 1, eligible: ["Jo", "Sam"] };
const open = { day: 7, eligible: people };
const plan = { weeks: 3, people, slots: [fixed, open] };

it("preserves the period, counts the actual placements and respects availability", () => {
  const { assignments, counts } = distribute(plan)!;
  expect(assignments).toHaveLength(6);
  expect(counts).toEqual([2, 2, 2]);
  expect(people.map((_,p) => assignments.filter(i => i === p).length)).toEqual(counts);
  expect(assignments.filter((_,i) => i % 2 === 0)).not.toContain(1);
  const text = rotationReply(plan, "es", ["Jo, Lou y Sam"]);
  expect(text).toContain("Semana 3");
  expect(text).toContain("domingo");
  expect(text).toContain("Jo 2×, Lou 2×, Sam 2×");
  expect(rotationReply(plan, "es", ["Jo y Lou"])).toBeUndefined();
  expect(rotationReply(plan, "en", ["Jo and Samuel","Lou"])).toBeUndefined();
});

it("can move an earlier assignment instead of taking a restricted slot twice", () => {
  const slots = [{...open, day: 0}, {...open, day: 0}, {day: 0, eligible: ["Jo"]}];
  const result = distribute({ weeks:1, people, slots })!;
  expect(result.counts).toEqual([1,1,1]);
  expect(result.assignments[2]).toBe(0);
});

it("rotates common weekdays when everyone is available", () => {
  const team = ["A","B"];
  const anonymous = {weeks:2, people:team, slots:[1,6].map(day => ({day, eligible:team}))};
  const result = distribute(anonymous);
  expect(result?.assignments).toEqual([0,1,1,0]);
  expect(rotationReply(anonymous, "fr", ["Pour deux personnes, deux semaines."])).toContain("A 2×, B 2×");
});

it("does not invent a balanced schedule if impossible, ambiguous or out of bounds", () => {
  expect(distribute({ ...plan, weeks:2 })).toBeUndefined();
  expect(distribute({ ...plan, slots:[fixed,{...fixed, day:2}] })).toBeUndefined();
  expect(distribute({ ...plan, slots:[fixed,fixed] })).toBeUndefined();
  expect(distribute({ ...plan, slots:[fixed,{...open,eligible:["Unknown"]}] })).toBeUndefined();
  expect(rotation.safeParse({ ...plan, weeks: 0 }).success).toBe(false);
  expect(rotation.safeParse({ ...plan, weeks: 13 }).success).toBe(false);
});
