import { expect, it } from "vitest";
import { planReply } from "../plan-reply";

const hit = { statement: "Wir gehen ins Kino, die Plätze sind noch offen." };
const choice = { index: 0, evidence: "Wir gehen ins Kino", answer: "Ihr wolltet ins Kino." };
const check = { relevant: true, entailed: true };

it("requires independent support and a relevant decision", () => {
  expect(planReply(hit, choice, check)).toBe(choice.answer);
  expect(planReply(hit, choice, {...check,relevant:false})).toBeUndefined();
  expect(planReply(hit, {...choice,evidence:"Wir",answer:"Wir fliegen."}, {...check,entailed:false}))
    .toBe("„"+hit.statement+"“");
});

it("rejects invented numbers, links and missing evidence even after approval", () => {
  for (const answer of ["Kino um 13:15 Uhr.", "https://example.com", "Ruf 123456789 an."]) {
    expect(planReply(hit, {...choice,answer}, check)).toBe("„"+hit.statement+"“");
  }
  expect(planReply(hit, {...choice,evidence:"Parkplatz"}, check)).toBe("„"+hit.statement+"“");
});
