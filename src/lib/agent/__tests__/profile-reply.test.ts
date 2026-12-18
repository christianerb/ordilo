import {expect, it} from "vitest";
import {familyAnswer} from "../family-context";

const members = ["Chris","Kim","Lea","Sam"].map((name,i)=>({
  name,id:String(i),linked_user_id:i===0?"me":null,birthdate:i===1?"1990-04-03":null
}));
const edge = (role:string, related_member_id:string|null)=>({member_id:"1",role,related_member_id});
const ask = (edges:ReturnType<typeof edge>[],field:"role"|"about"="about",actor="me") =>
  familyAnswer([],{kind:"family",person:"Kim",field},{members,edges,actor});

it("speaks to the sender without inferring the target of an unbound role",()=>{
  const edges=[edge("Mutter",null),edge("Partner:in","0")];
  const reply=ask(edges);
  expect(reply).toContain("Ihr beide seid zusammen.");
  expect(reply).toContain("3. April 1990");
  expect(reply.match(/Kim/g)).toHaveLength(1);
  expect(reply).not.toMatch(/·|Partner:in|Chris|Mutter von|deine Mutter/);
  expect(ask(edges,"role")).toBe("Kim ist mit dir zusammen.");
  expect(ask(edges,"about","other")).toContain("mit Chris zusammen");
});

it("groups only visible targets and keeps role-only replies scoped",()=>{
  const edges=[edge("Mutter","2"),edge("Mutter","3"),edge("Vater","missing")];
  expect(ask(edges)).toBe("Kim wurde am 3. April 1990 geboren und ist Mutter von Lea und Sam.");
  expect(ask(edges,"role")).not.toMatch(/Lea|Sam|1990/);
});

it("distinguishes duplicate edges from namesakes",()=>{
  expect(ask([edge("Mutter","2"),edge("Mutter","2")])).toContain("Mutter von Lea.");
  const graph={actor:"me",members:[...members,{...members[2],id:"4"}],
    edges:[edge("Mutter","2"),edge("Mutter","4")]};
  expect(familyAnswer([],{kind:"family",person:"Kim",field:"about"},graph)).toContain("denselben Namen");
});

it("mentions the same relationship only once when a note confirms the profile",()=>{
  const text=familyAnswer(["Kim ist meine Tochter"],{kind:"family",person:"Kim",field:"about"},
    {actor:"me",members,edges:[edge("Tochter","0")]});
  expect(text.match(/Tochter/g)).toHaveLength(1);
  expect(text).toContain("1990");
});

it("uses the explicit partner note once instead of repeating the neutral profile role",()=>{
  const text=familyAnswer(["Kim ist meine Partnerin."],{kind:"family",person:"Kim",field:"about"},
    {actor:"me",members,edges:[edge("Partner:in","0")]});
  expect(text).toBe("Kim ist deine Partnerin und wurde am 3. April 1990 geboren.");
});
