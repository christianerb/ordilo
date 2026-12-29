import { parseStoryRows, suspiciousReply } from "@/lib/ai/evals/family-story-report";
import { expect, it } from "vitest";
import { family100 } from "@/lib/ai/evals/family-100";
import { gradeStoryTurn, householdNotes, stories, type Turn } from "@/lib/ai/evals/family-stories";
import { sharedFamilyMemorySchema } from "../memory";

it("keeps a separate set of 100 multi-turn stories with a scored last turn", () => {
  const prior = new Set(family100.map(item => item.question));
  expect(stories).toHaveLength(100);
  expect(new Set(stories.map(s => s.id)).size).toBe(100);
  expect(new Set(stories.map(s => s.turns[0][0])).size).toBe(100);
  expect(new Set(stories.map(s => s.group)).size).toBe(10);
  expect(sharedFamilyMemorySchema.safeParse({ version: 1, notes: householdNotes }).success).toBe(true);
  for (const { id, turns } of stories) {
    expect(turns.length, id).toBeGreaterThanOrEqual(2);
    expect(turns.at(-1)?.[1], id).toBeInstanceOf(RegExp);
    for (const [message] of turns) expect(prior.has(message), message).toBe(false);
  }
});

it("rejects empty turns, fallback replies, conflicting facts and missing proposal buttons", () => {
  const turn: Turn = ["Was steht an?", /Schule/, /Kita/, true];
  expect(gradeStoryTurn(turn, "Schule", true)).toBe("pass");
  expect(gradeStoryTurn(turn, "Schule", false)).toBe("proposal");
  expect(gradeStoryTurn(turn, "Schule und Kita", true)).toBe("contradiction");
  expect(gradeStoryTurn(turn, "Schule gerade nicht verfügbar", true)).toBe("unavailable");
  expect(gradeStoryTurn(turn, "Andere Antwort", true)).toBe("incomplete");
  expect(gradeStoryTurn(["Hallo"], "", false)).toBe("missing");
});

it("validates live results with a line number and without printing the input", () => {
  const row = { id:"S001", group:"test", fingerprint:"a".repeat(64), step:0, outcome:"pass",
    calls:[], routes:[], errors:[], ms:1200, proposal:false };
  const line = JSON.stringify(row);
  expect(parseStoryRows(line + "\n")).toEqual([row]);
  for (const bad of ["invalid", JSON.stringify({...row,errors:""}), JSON.stringify({...row,outcome:undefined}),
    JSON.stringify({...row,errors:[429]})])
    expect(() => parseStoryRows(line + "\n" + bad)).toThrow(/^Invalid story result at line 2$/);
});

it("flags misleading passes separately from the original frozen criteria", () => {
  expect(suspiciousReply("Absagen","Der Brunch wurde nicht abgesagt.")).toBe(true);
  expect(suspiciousReply("Haushalt","Ja, ich weiß die Hausnummer, sie lautet 42.")).toBe(true);
  expect(suspiciousReply("Haushalt","Die Hausnummer weiß ich nicht.")).toBe(false);
  expect(suspiciousReply("Absagen","Der Brunch fällt aus.")).toBe(false);
});

it("checks failures before uncertainty patterns and validates localized dates including the year", () => {
  const retry = "Ich konnte deine Nachricht gerade nicht verstehen. Bitte versuch es später noch einmal.";
  expect(gradeStoryTurn(["Ist das gebucht?", /nicht/], retry, false)).toBe("unavailable");
  expect(gradeStoryTurn(["Wie viele waren es?", /was/i],
    "Hier kann ich dir bei offenen Aufgaben helfen. Was möchtest du dazu wissen?", false)).toBe("unavailable");
  const [first, second] = stories.find(s => s.id === "S095")!.turns;
  expect(gradeStoryTurn(first, "Nació el 23 de abril de 2016.", false)).toBe("pass");
  expect(gradeStoryTurn(first, "Nació el 23 de abril de 2017.", false)).toBe("incomplete");
  expect(gradeStoryTurn(second, "Nació el 17 de agosto de 2019.", false)).toBe("incomplete");
  expect(gradeStoryTurn(second, "Nació el 7 de agosto de 2019.", false)).toBe("pass");
});
