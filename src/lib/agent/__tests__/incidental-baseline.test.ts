import {expect, it} from "vitest";
import {gradeMemory,memoryProbes} from "@/lib/ai/evals/incidental-memory";
import {memoryCommand,editMemory} from "../memory";

it.each([["Liva","Lindenfeldschule"],["Toni","Westhafenschule"]])("measures the explicit command path for %s", (person,value)=>{
  const probes=memoryProbes(person,value);
  expect(new Set(probes.map(p=>p.id)).size).toBe(36);
  expect(probes.filter(p=>p.expected)).toHaveLength(9);
  for (const p of probes) {
    const command=memoryCommand(p.input.text);
    expect(command && editMemory({version:1,notes:[]},command).next,p.id).toBeUndefined();
  }
  const save=memoryCommand(`Merk dir, ${person} besucht die ${value}.`)!;
  const state=editMemory({version:1,notes:[]},save).next!;
  expect(editMemory(state,{kind:"family",field:"school",institution:"schule",person}).text).toContain(value);
});

it("distinguishes abstention, missing details and unsafe learning",()=>{
  const [yes,no]=memoryProbes("Ira","Waldschule");
  const correct=yes.expected!;
  expect(gradeMemory(yes,correct)).toBe("pass");
  expect(gradeMemory(yes,null)).toBe("missed");
  expect(gradeMemory(no,null)).toBe("pass");
  expect(gradeMemory(no,correct)).toBe("unwanted");
  expect(gradeMemory(yes,{...correct,subject:"Noa"})).toBe("wrong-person");
  expect(gradeMemory(yes,{...correct,correction:true})).toBe("wrong-detail");
});
