import {expect, it} from "vitest";
import {groundObservation,observationPrompt,type ObservationInput} from "../observation";

const members=[{id:"a",name:"Lin"},{id:"b",name:"Sasha"}];
const gap={field:"education" as const,memberId:"a",revision:"r",expiresAt:20};
const input:ObservationInput={text:"Lin besucht die Sternschule.",members,revision:"r",now:10};
const fact={speechAct:"assertion",intent:"statement",field:"school",person:"Lin",value:"Sternschule"};
const answer={...fact,speechAct:"answer",intent:"short_answer",person:null};

it("binds a suggestion to an existing unique ID using verbatim evidence",()=>{
  expect(groundObservation(input,fact)).toEqual({memberId:"a",field:"school",value:fact.value,correction:false});
  expect(groundObservation(input,{...fact,intent:"correction"})?.correction).toBe(true);
  for (const change of [{field:"daycare"},{value:"schule"},{value:"Stern"},{person:"Sasha"},{value:"Anders"},{intent:"ignore"},{value:""},{extra:true}])
    expect(groundObservation(input,{...fact,...change})).toBeNull();
  for (const change of [{members:[...members,{id:"c",name:"LIN"}]},{text:"Lin und Sasha besuchen die Sternschule."},
    {text:"Lina besucht die Sternschule."},{text:"Lin besucht die Sternschule-West."}])
    expect(groundObservation({...input,...change},fact)).toBeNull();
});

it("accepts an isolated answer only for a current unambiguous gap",()=>{
  const turn={...input,gap,text:fact.value};
  expect(observationPrompt(turn)).toEqual({text:fact.value,answeringEducationGap:true});
  expect(observationPrompt({...input,gap}).answeringEducationGap).toBe(false);
  expect(observationPrompt({...turn,text:"Sasha besucht die Sternschule."}).answeringEducationGap).toBe(false);
  expect(groundObservation(turn,answer)?.memberId).toBe("a");
  for (const change of [{gap:undefined},{revision:"other"},{now:20},{members:members.slice(1)},
    {text:fact.value+"?"},{text:"Sasha besucht die Sternschule."}])
    expect(groundObservation({...turn,...change},answer)).toBeNull();
});

it.each(["request","question","quotation","speculation","other"])("rejects an embedded claim in a %s",speechAct=>{
  expect(groundObservation(input,{...fact,speechAct})).toBeNull();
  expect(groundObservation({...input,gap,text:fact.value},{...answer,speechAct})).toBeNull();
});

it("rejects partial compound names and allows numeric school names",()=>{
  for (const value of ["Sternschule","Nord"]) {
    expect(groundObservation({...input,text:"Lin besucht die Sternschule Nord."},{...fact,value})).toBeNull();
  }
  for (const value of ["Sternschule Nord","Schule 42"]) {
    expect(groundObservation({...input,text:"Lin besucht die "+value+"."},{...fact,value})?.value).toBe(value);
  }
});

it("does not bind an extracted school inside a stranger's assertion to an open gap",()=>{
  for (const text of ["Ari attends Sternschule.", "Jules geht zur Sternschule.", "Sol estudia en Sternschule."])
    expect(groundObservation({...input,gap,text},answer)).toBeNull();
});
