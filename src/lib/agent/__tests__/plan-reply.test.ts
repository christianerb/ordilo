import {expect, it} from "vitest";
import {allowHint,planReply} from "../plan-reply";

const now=new Date("2026-03-01T10:00:00Z");
const hit={statement:"Wir gehen ins Kino, die Plätze sind noch offen.",event:"a".repeat(64),
  observed:now.toISOString(),expires:"2026-03-20T10:00:00Z"};
const selection={index:0,evidence:"Wir gehen ins Kino",answer:"Ihr wolltet ins Kino.",
  unresolved:"die Plätze sind noch offen",hint:"Die Plätze waren noch offen."};
const options={initiative:true,preferences:{},now};
it("offers a grounded extra detail only once on an active recent plan",()=>{
  expect(planReply(hit,selection,options)).toEqual({text:selection.answer+" "+selection.hint,hintEvent:hit.event});
  for(const delta of [{initiative:false},{lastHint:hit.event},{preferences:{short:true}},{now:new Date("2026-03-02T10:00:00Z")}]) {
    expect(planReply(hit,selection,{...options,...delta})).toEqual({text:selection.answer});
  }
  expect(allowHint({...hit,ended:now.toISOString()},options)).toBe(false);
  expect(allowHint({...hit,expires:now.toISOString()},options)).toBe(false);
});
it("never delivers made-up times, links or hints with absent evidence",()=>{
  for(const answer of ["Kino um 13:15 Uhr.","https://example.com","Ruf 123456789 an."]) {
    expect(planReply(hit,{...selection,answer},options).text).toBe("„"+hit.statement+"“");
  }
  expect(planReply(hit,{...selection,unresolved:"Parkplatz"},options)).toEqual({text:selection.answer});
});
