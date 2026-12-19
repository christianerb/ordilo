import { expect, it } from "vitest";
import { planReply, checkedReply, hintDeadline } from "../plan-reply";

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

const now=new Date("2026-03-29T14:00:00Z");
const active={...hit,event:"event",statement:"Wir gehen morgen ins Kino, die Plätze sind noch offen.",
  observed:now.toISOString(),expires:"2026-03-30T12:00:00Z"};
it("limits opt-in follow-ups to the same decision and Berlin day",()=>{
  for (const statement of ["morgen","tomorrow","domani","mañana"]) {
    expect(hintDeadline({...active,statement},active.event,{},now)).toBe("2026-03-29T22:00:00.000Z");
  }
  for(const entry of [{ended:active.observed},{event:"other"},
    {observed:"2026-03-28T15:00:00Z"},{expires:now.toISOString()}])
    expect(hintDeadline({...active,...entry},active.event,{},now)).toBeUndefined();
  expect(hintDeadline(active,undefined,{},now)).toBeUndefined();
  expect(hintDeadline(active,active.event,{short:true},now)).toBeUndefined();
  expect(hintDeadline(active,active.event,{tone:"direct"},now)).toBeUndefined();
});

it("drops an unsupported hint independently of the answer",()=>{
  const selected={...choice,when:"morgen",day:"2026-03-30",evidence:active.statement,hint:"Die Plätze sind noch offen."};
  const verified={...check,dateSupported:true,open:true,repeatsAnswer:false};
  const deadline=hintDeadline(active,active.event,{},now);
  expect(checkedReply(active,selected,verified,deadline)).toEqual({
    text:choice.answer+" "+selected.hint,watch:true,expires:deadline});
  for(const change of [{day:"2026-03-31"},{when:"Monday"},{day:null},{when:null}])
    expect(checkedReply(active,{...selected,...change},verified,deadline)?.text).toBe(choice.answer);
  const later={...active,statement:active.statement.replace("morgen","übermorgen")};
  expect(checkedReply(later,{...selected,evidence:later.statement},verified,deadline)?.watch).toBe(false);
  expect(checkedReply(active,selected,{...verified,entailed:false})).toBeUndefined();
  expect(checkedReply(active,{...selected,evidence:"invalid"},verified)).toBeUndefined();
  expect(checkedReply(active,selected,verified)?.text).toBe(choice.answer);
  for (const change of [{dateSupported:false},{open:false},{repeatsAnswer:true}])
    expect(checkedReply(active,selected,{...verified,...change},deadline)?.text).toBe(choice.answer);
  expect(checkedReply(active,{...selected,hint:"Ab 19 Uhr."},verified,deadline)?.text).toBe(choice.answer);
});
