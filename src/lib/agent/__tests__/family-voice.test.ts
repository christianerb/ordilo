import { expect, it } from "vitest";
import { familyVoice } from "@/lib/ai/evals/family-voice";
import { familyAnswer, familyQuestion } from "../family-context";
import { dialogueIdentity, familyDialogue } from "../family-dialogue";
import { focusFor, type Focus } from "../family-focus";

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


const focus: Focus = { person:"nika", field:"school", graph:"f".repeat(64), memory:null };
const fact = "Nika besucht die Grundschule West.";
const hash = "a".repeat(64);

it("does not infer a school change, a source or a need for advice from repetitions", () => {
  let prior: Focus | undefined;
  const answers = Array.from({length:5}, () => {
    const response = familyDialogue(fact,focus,hash,prior,100);
    prior = response.next;
    return response.text;
  });
  expect(answers).toEqual([fact, ...Array(4).fill("Grundschule West.")]);
  expect(JSON.stringify(prior)).not.toContain("West");
});

it("only shortens a fresh, identical local read for the same person", () => {
  const prior = familyDialogue(fact, focus, hash, undefined, 0).next;
  const changed = "Nika besucht die Schule Süd.";
  expect(familyDialogue(changed, focus, "b".repeat(64), prior, 1).text).toBe(changed);
  expect(familyDialogue(fact, focus, hash, prior, 1_800_000).text).toBe(fact);
  expect(familyDialogue(fact, {...focus, memory:"new"}, hash, prior, 1).text).toBe(fact);
  const other = familyDialogue("Kim besucht die Schule Süd.", {...focus, person:"kim"}, "b".repeat(64), prior, 1);
  expect(familyDialogue(fact, focus, hash, other.next, 2).text).toBe(fact);
  for (const full of [fact + " Ich kann das nicht prüfen.", "Kim besucht die Schule Süd.", fact + "\nZweite Angabe."]) {
    const first = familyDialogue(full, focus, hash, undefined, 0);
    expect(familyDialogue(full, focus, hash, first.next, 1).text).toBe(full);
  }
});

it("retains the activity unless that exact activity is already the focus", () => {
  const text = "Nika hat donnerstags um 15:30 Uhr Schwimmen.";
  const training = {...focus, field:"routine" as const, activity:"schwimmen"};
  const first = familyDialogue(text, training, hash, undefined, 0);
  expect(familyDialogue(text, training, hash, first.next, 1).text).toBe("Donnerstags um 15:30 Uhr.");
  const day = {...training, activity:undefined, day:"donnerstags"};
  expect(familyDialogue(text, day, hash, first.next, 1).text).toBe(text);
  expect(familyDialogue(text, {...training, activity:"tennis"}, hash, first.next, 1).text).toBe(text);
});

it("remembers a gap across another topic and resets when data changes or expires", () => {
  const unknown = {...focus,gap:true};
  const text = "Welche Schule Nika besucht, weiß ich nicht. Wie heißt sie?";
  const first = familyDialogue(text,unknown,hash,undefined,10);
  const other = familyDialogue("Eine andere Antwort.",{...focus,field:"birthday"},"b".repeat(64),first.next,20);
  expect(familyDialogue(text,unknown,hash,other.next,30).text).not.toContain("Wie heißt sie?");
  expect(familyDialogue(text,unknown,hash,other.next,1800010).text).toBe(text);
  expect(familyDialogue(text,{...unknown,graph:"e".repeat(64)},hash,other.next,30).text).toBe(text);
  expect(familyDialogue(text,{...unknown,memory:"changed"},hash,other.next,30).text).toBe(text);
});

it("never turns repeated gaps across people into a request for private information", () => {
  let prior: Focus | undefined;
  const answers = ["Kim","Alex","Sam","Noa","Mika"].map((person,index) => {
    const query = familyQuestion(index % 2 ? "Welche Schule besucht " + person + "?" : "Wo geht " + person + " zur Schule?");
    if (query?.kind !== "family") throw Error("Missing family question");
    const current = {...focus,person:person.toLowerCase(),institution:query.institution,gap:true};
    const text = familyAnswer([],query,{actor:"a",edges:[],members:[
      {name:person,id:"p",linked_user_id:null,birthdate:null}
    ]});
    const response = familyDialogue(text,current,dialogueIdentity(current,text),prior,100);
    prior = response.next;
    expect(response.text).toContain(person);
    return response.text;
  });
  expect(answers.join(" ")).not.toContain("Wie heißt sie?");
  expect(answers.filter(text => text.includes("?"))).toHaveLength(0);
});

it("never implies knowledge of a missing relationship, birthday or note", () => {
  const snapshot = {revision:focus.graph,graph:{actor:"a",edges:[],members:[
    {name:"Nika",id:"n",birthdate:null,linked_user_id:null},
  ]}};
  for (const command of [
    {kind:"lookup",topic:"Nika"},
    {kind:"family",field:"role",person:"Nika"},
    {kind:"profiles",query:{type:"birthday",name:"nika"}},
  ] as const) {
    const current = focusFor(command,[],snapshot,null)!.familyFocus!;
    expect(current.gap).toBe(true);
    let prior: Focus | undefined;
    for (let i=0;i<5;i++) {
      const turn = familyDialogue("Eine Angabe fehlt. Was möchtest du wissen?",current,hash,prior,i);
      if (i) expect(turn.text).toBe("Eine Angabe fehlt.");
      prior = turn.next;
    }
  }
});

it("keeps a private answer intact and never invents history when the source is known",()=>{
  const learned={...focus,evidence:{member:"id",kind:"school" as const}};
  let prior:Focus|undefined;
  for (let i=0;i<5;i++){
    const answer=familyDialogue("Freie Schule.",learned,hash,prior,i);
    expect(answer.text).toBe("Freie Schule.");
    prior=answer.next;
  }
});

it("acknowledges a change of person without repeating the request for information",()=>{
  const missing={...focus,gap:true};
  const first=familyDialogue("Eine Schule fehlt.",missing,hash,undefined,10);
  const second=familyDialogue("Eine Schule fehlt.",missing,hash,first.next,20);
  const third=familyDialogue("Welche Schule Ela besucht, weiß ich nicht.",
    {...missing,person:"ela",display:"Ela"},hash,second.next,30);
  expect(third.text).toContain("Ela");
  expect(third.text).not.toContain("?");
  expect(third.text).not.toContain("Nika");
});
