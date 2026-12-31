import { expect, it } from "vitest";
import { familySummary, summarizeFamily, type FamilySummary } from "../family-summary";
import type { FamilyGraph } from "../family-graph";

const graph: FamilyGraph = {
  actor: "actor",
  members: [
    { id: "p", name: "Sam", birthdate: "1983-07-14", linked_user_id: "actor" },
    { id: "q", name: "Paz", birthdate: "2008-03-01", linked_user_id: null },
  ],
  edges: [{ member_id: "q", related_member_id: "p", role: "Kind" }],
};
const notes = ["Paz ist mein Kind", "Paz hat mittwochs um 17 Uhr Judo", "Sam hat montags um 13 Uhr Judo"];
const ask = (query: FamilySummary["query"], text = "", g = graph) => summarizeFamily({query},text,g,notes);

it("uses profile IDs for comparisons and verifies every named subject", () => {
  const request = { operation: "younger", first: "Paz", second: "Sam" } as const;
  expect(ask(request,"Sam o Paz")).toContain("Paz ist jünger");
  expect(ask({...request,operation:"older"},"Paz or Sam")).toContain("Sam ist älter");
  expect(ask(request,"Sam oder Pazzo")).not.toContain("jünger");
  const duplicate = { ...graph, members: [...graph.members,{ ...graph.members[1],id:"d" }] };
  expect(ask(request,"Paz und Sam",duplicate)).not.toContain("jünger");
  expect(ask(request,"Paz und Sam",{ ...graph,members:graph.members.map(m=>({...m,birthdate:null})) })).not.toContain("jünger");
});

it("keeps the profile count separate from confirmed roles and avoids double counting", () => {
  expect(ask({operation:"countProfiles"})).toContain("2");
  expect(ask({operation:"countRelatives",relative:"children"})).toContain("1 Person");
  expect(ask({operation:"countRelatives",relative:"son"})).not.toContain("1 Person");
  expect(ask({operation:"birthdaysInMonth",month:3})).toContain("Paz");
  expect(ask({operation:"birthdaysInMonth",month:3})).not.toContain("Sam");
  expect(familySummary.safeParse({query:{operation:"birthdaysInMonth",month:13}}).success).toBe(false);
});

it("intersects activity and ISO weekday and keeps unrelated routines private", () => {
  const query = {operation:"participants",activity:"Judo",weekday:3} as const;
  expect(ask(query,"¿Quién practica judo?")).toContain("Paz");
  expect(ask(query,"Judo")).not.toMatch(/Sam|17 Uhr/);
  expect(ask({...query,weekday:1},"Judo")).toContain("Sam");
  expect(ask(query,"Golf")).not.toContain("Paz");
  expect(ask({...query,weekday:7},"Judo")).not.toContain("Paz");
});

it("grounds activity categories in the current message and respects all requested days", () => {
  const routines = ["Paz hat samstags um 14 Uhr Fechten", "Sam hat montags um 13 Uhr Fechten"];
  const query = { operation: "participants" as const, activity: "fencing", weekday: [6, 7] };
  const read = (text: string) => summarizeFamily({ query }, text, graph, routines);
  expect(read("Wer geht am Wochenende zum Fechten?")).toContain("Paz");
  expect(read("Who has fencing on the weekend?")).not.toContain("Sam");
  expect(read("Who has fencing on the weekend?")).toContain("Paz");
  expect(read("Wer spielt am Wochenende Tennis?")).not.toMatch(/Sam|Paz/);
  expect(familySummary.safeParse({ query: { ...query, weekday: [0, 7] } }).success).toBe(false);
});

it("does not turn a negation, alternative or conflicting note into attendance", () => {
  const query = {operation:"participants",activity:"Fechten",weekday:2} as const;
  const positive = "Paz hat dienstags um 13 Uhr Fechten";
  for (const tail of ["kein Fechten mehr", "Judo statt Fechten", "um 13 Uhr Fechten abgesagt"]) {
    const negative = "Paz hat dienstags " + tail;
    for (const input of [[negative], [positive,negative], [negative,positive]]) {
      expect(summarizeFamily({query},"Wer hat Fechten?",graph,input)).not.toContain("Paz");
    }
  }
  expect(summarizeFamily({query},"Wer hat Fechten?",graph,[positive])).toContain("Paz");
  expect(ask({operation:"countProfiles"},"",{...graph,members:graph.members.slice(0,1)})).toContain("ist ein Familienprofil");
});

it("can identify a confirmed weekly activity without an explicit time", () => {
  const request = {query:{operation:"participants",activity:null,weekday:2}} as const;
  const askDay = (note: string) => summarizeFamily(request,"Wer ist dienstags dabei?",graph,[note]);
  expect(askDay("Paz hat dienstags Judo")).toContain("Paz");
  expect(askDay("Paz hat dienstags kein Judo mehr")).not.toContain("Paz");
  expect(askDay("Paz hat dienstags frei")).not.toContain("Paz");
});

it("distinguishes a roster from a count and ranks only complete profiles", () => {
  expect(ask({operation:"listProfiles"})).toContain("Sam, Paz");
  expect(ask({operation:"listProfiles"})).not.toContain("1983");
  expect(ask({operation:"youngest"})).toContain("ist Paz");
  expect(ask({operation:"oldest"})).toContain("ist Sam");
  for (const operation of ["oldest","youngest"] as const) {
    const tie = graph.members.map(m => ({...m,birthdate:"1980-01-02"}));
    expect(ask({operation},"",{...graph,members:tie})).toContain("sind Sam und Paz");
    expect(ask({operation},"",{...graph,members:[tie[0],{...tie[1],birthdate:null}]})).not.toMatch(/Sam|Paz/);
  }
});

it("distinguishes calendar order from age and reports ties and missing dates", () => {
  const request = { operation: "lastBirthdayInYear" } as const;
  expect(ask(request)).toBe("Sam · 14.07.");
  expect(ask(request,"",{ ...graph, members: graph.members.map(m => ({ ...m, birthdate: null })) })).not.toContain("Sam");
  expect(ask(request,"",{ ...graph, members: graph.members.map(m => ({ ...m, birthdate: "2018-01-05" })) })).toContain("Sam und Paz");
  expect(ask({ operation: "listBirthdays" })).toContain("01.03.2008");
});

it("retains a subject for a follow-up only after a unique age comparison", () => {
  const request = { query: { operation: "older", first: "Sam", second: "Paz" } } as const;
  const subjects: string[] = [];
  for (const text of ["Paz oder Sam", "Sam oder wer?"])
    summarizeFamily(request,text,graph,notes, name => subjects.push(name));
  expect(subjects).toEqual(["Sam"]);
});

it("counts and ranks only confirmed relatives, preserving gaps and ties", () => {
  const query = { operation: "oldestRelative", relative: "children" } as const;
  const other = { ...graph.members[1], name: "Rio", id: "r" };
  const family = { ...graph, members: [...graph.members, other], edges: [...graph.edges, { ...graph.edges[0], member_id: "r" }] };
  expect(ask(query, "", family)).toContain("Paz und Rio");
  other.birthdate = "2010-03-01";
  expect(ask(query, "", family)).toMatch(/2 Personen.*Paz/);
  expect(ask({ ...query, operation: "youngestRelative" }, "", family)).toContain("Rio");
  expect(ask(query, "", { ...family, members: [...graph.members, { ...other, birthdate: null }] })).toContain("fehlen");
});

it("counts incomplete dates and flags shared name prefixes without merging identities", () => {
  const extra = { ...graph.members[1], id:"other", name:"PAZ Winter", birthdate:null };
  const more = { ...graph, members:[...graph.members,extra] };
  expect(ask({operation:"missingBirthdays"},"",more)).toContain("1 von 3");
  expect(ask({operation:"missingBirthdays"})).toContain("0 von 2");
  expect(ask({operation:"similarNames"},"",more)).toContain("2 Profilen");
  expect(ask({operation:"similarNames"})).toContain("keine");
  expect(ask({operation:"countProfiles"},"",more)).toContain("3");
});

it("calculates upcoming ages at Berlin midnight and preserves ties and incomplete coverage", () => {
  const members = [...graph.members, { ...graph.members[1], id:"z", name:"Ari", birthdate:"2009-03-01" },
    { ...graph.members[1], id:"y", name:"Jay", birthdate:null }];
  const next = (operation: "nextBirthday" | "nextBirthdayWithAge", now: string) =>
    summarizeFamily({query:{operation}}, "", {...graph,members}, [], undefined, new Date(now));
  const result = next("nextBirthdayWithAge", "2026-02-28T23:10:00Z");
  expect(result).toContain("Paz (18) und Ari (17)");
  expect(result).toContain("fehlen");
  expect(next("nextBirthday","2026-03-01T23:10:00Z")).toContain("Sam");
  expect(next("nextBirthday","2026-03-01T23:10:00Z")).not.toContain("(43)");
});

it("never reports a future profile as the next birthday", () => {
  const future = { ...graph.members[1], birthdate:"2028-04-04" };
  const lookup = (members: FamilyGraph["members"]) => summarizeFamily(
    {query:{operation:"nextBirthdayWithAge"}}, "", {...graph,members}, [], undefined, new Date("2026-03-01"));
  expect(lookup([future])).toContain("fehlen");
  expect(lookup([future,graph.members[0]])).toContain("Sam (43)");
  expect(lookup([future,graph.members[0]])).toContain("fehlen");
});

it("resolves a requested birthday boundary independently from the message date", () => {
  const next = (from:string) => summarizeFamily({query:{operation:"nextBirthdayFrom",from,withAge:true}},
    "",graph,[],undefined,new Date("2026-03-01T10:00:00Z"));
  expect(next("2026-03-01")).toContain("Paz (18)");
  expect(next("2026-03-02")).toContain("Sam (43)");
  expect(next("2027-01-01")).toContain("Paz (19)");
});

it("stops at the representable year boundary for leap birthdays", () => {
  const leap = {...graph,members:[{...graph.members[0],birthdate:"2000-02-29"}]};
  expect(ask({operation:"nextBirthdayFrom",from:"9998-01-01",withAge:false},"",leap)).toContain("fehlen");
});

it("retains a single verified participant with the applied filters, never an ambiguous group", () => {
  const subjects: unknown[] = [];
  const read = (weekday: number | null, family = graph) => summarizeFamily({
    query: { operation: "participants", activity: "Judo", weekday },
  }, "Wer geht zum Judo?", family, notes, (name, filter) => subjects.push([name, filter]));
  read(null);
  read(2);
  read(3, { ...graph, members: graph.members.slice(0, 1) });
  read(3, { ...graph, members: [...graph.members, { ...graph.members[1], id: "duplicate" }] });
  expect(subjects).toEqual([]);
  read(3);
  expect(subjects).toEqual([["Paz", { activity: "judo", day: "mittwochs" }]]);
});
