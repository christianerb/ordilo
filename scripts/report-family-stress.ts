import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { z } from "zod";
import { familyYear } from "../src/lib/ai/evals/family-year.ts";
import { reportedFact } from "../src/lib/ai/evals/location-baseline.ts";

const digest = createHash("sha256").update(readFileSync("src/lib/ai/evals/family-stress.ts")).digest("hex");
const schema = z.object({
  fingerprint:z.literal(digest), id:z.string().regex(/^F[0-9]$/), day:z.number().int(), step:z.number().int(),
  message:z.string().min(1), answer:z.string(), calls:z.array(z.string()), outcome:z.string(),
  ms:z.number().nonnegative().nullable(), usd:z.number().nonnegative().nullable(),
});
type Row=z.infer<typeof schema>;
const first=new Map<string,Row>();
const latest=new Map<string,Row>();
const attempts:Row[]=[];
const expected=new Set<string>();
for(let i=0;i<10;i++) {
  let day=0;
  for(const period of [...familyYear,{elapsed:0}]) {
    for(let step=0;step<(period.elapsed?41:8);step++) expected.add(["F"+i,day,step].join("/"));
    day+=period.elapsed;
  }
}
const files=process.argv.slice(2);
if (new Set(files).size!==files.length) throw Error("Duplicate file");
for(const file of files) {
  const seen=new Set<string>();
  for(const line of readFileSync(file,"utf8").trim().split("\n")) {
    const raw=JSON.parse(line);
    if(["inventory","restored","evidence"].includes(raw.group)) continue;
    const row=schema.parse(raw);
    const key=[row.id,row.day,row.step].join("/");
    if(!expected.has(key) || seen.has(key) || (first.has(key) && first.get(key)?.message!==row.message))
      throw Error("Unexpected or duplicate case "+key);
    seen.add(key);
    // Apply the strengthened assertion to earlier runs as well.
    if(row.outcome==="pass" && reportedFact(row.message) &&
      /keine eindeutige Absprache|nichts Eindeutiges|Welche der Absprachen|Für wen suchst du/i.test(row.answer))
      row.outcome="misread";
    if(!first.has(key)) first.set(key,row);
    latest.set(key,row);
    attempts.push(row);
  }
}
if(first.size!==expected.size) throw Error("Incomplete coverage: "+first.size);
function stats(rows:Row[]) {
  const times=rows.flatMap(r=>r.ms===null?[]:[r.ms]).sort((a,b)=>a-b);
  return {count:rows.length,passed:rows.filter(r=>r.outcome==="pass").length,
    modeled:rows.filter(r=>r.calls.length).length, calls:rows.reduce((n,r)=>n+r.calls.length,0),
    knownUSD:rows.reduce((n,r)=>n+(r.usd??0),0),unpriced:rows.filter(r=>r.usd===null).length,
    medianMs:times[Math.ceil(times.length*.5)-1],p95Ms:times[Math.ceil(times.length*.95)-1]};
}
console.log(JSON.stringify({first:stats([...first.values()]),latest:stats([...latest.values()]),attempts:stats(attempts)},null,2));
if([...latest.values()].some(r=>r.outcome!=="pass")) process.exitCode=1;
