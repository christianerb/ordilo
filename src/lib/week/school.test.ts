// @vitest-environment node
import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { emptyPlan, planner, type PlanEvent } from "./model";
import { logistics } from "./plan";
import { converse, begin } from "./conversation";
import { candidate } from "./talk";
import { shopping } from "./shopping";

function family() {
  const members = ["Mia", "Elias", "Anna"].map((name) => ({ id: randomUUID(), name, account: randomUUID() }));
  const actor = members[2].account,
    today = "2026-03-23";
  let p = emptyPlan();
  const events: PlanEvent[] = [];
  function send(text: string, allow = true) {
    expect(candidate(text)).toBeTruthy();
    const result = converse(
      p,
      { today, actor, members, events, start: begin(text, today).day, id: randomUUID() },
      text,
      allow,
    );
    if (!result) throw new Error("Missing answer for " + text);
    p = planner.parse(result.plan);
    return result.text;
  }
  return { members, events, send, read: () => p, day: (d: string) => logistics(p, events, members, d) };
}

it("keeps school supplies and transport scoped to the child, day, and school term", () => {
  const { send, day, read, members } = family();
  expect(send("Stundenplan Mia dienstags 8:00–13:15, Mathe und Sport, mit Turnbeutel und Wasser")).toContain(
    "Turnbeutel",
  );
  send("Stundenplan Elias Dienstag 09:00 bis 14:30, Kunst, mit Pinsel");
  const ride = send("Ich hole Mia am Dienstag von der Schule ab");
  expect(ride).toContain("holt Anna");
  expect(read().rides[0].pack).toEqual(["Turnbeutel", "Wasser"]);
  expect(day("2026-03-31").schedule).toHaveLength(2);
  expect(day("2026-03-31").schedule[0].ride).toBeUndefined();
  expect(send("Wann haben wir alle frei?")).toContain("14:30–20:00");
  send("Ferien für Mia vom 24.03. bis 31.03.");
  expect(day("2026-03-24").schedule[0].attendees).toEqual([members[1].id]);
  expect(day("2026-03-31").schedule).toHaveLength(1);
  expect(day("2026-04-07").schedule).toHaveLength(2);
  expect(send("Stundenplan Mia")).toContain("schulfrei");
  expect(send("Stundenplan Mia")).not.toContain("Kunst");
  send("Ferien für Mia vom 24.03. bis 31.03. löschen");
  expect(day("2026-03-24").schedule[0].ride?.collect).toBe(members[2].id);
  send("Stundenplan Mia Dienstag löschen");
  expect(day("2026-04-07").schedule).toHaveLength(1);
  expect(read().rides).toHaveLength(0);
});
it("never guesses a profile, an inverted lesson time or a missing calendar grant", () => {
  const { send, read } = family();
  expect(() => send("Stundenplan Mia Dienstag 10:00–09:00, Mathe")).toThrow(/Unterrichtszeit/);
  expect(() => send("Stundenplan Petra Dienstag 8:00–13:00, Sport")).toThrow(/Familienprofilen/);
  expect(() => send("Stundenplan Mia Dienstag 8:00–13:00, Sport", false)).toThrow(/Zugriff/);
  expect(read().lessons).toHaveLength(0);
});
it("preserves explicit party errands after the event moves or disappears", () => {
  const { send, read, events } = family();
  const text = "Einladung Freitag Geburtstag, besorgen Geschenk und Karte";
  expect(() => send(text)).toThrow(/Termin/);
  events.push({
    id: randomUUID(),
    day: "2026-03-27",
    title: "Geburtstag",
    start: "15:00",
    end: "17:00",
    owner: null,
    location: null,
    attendees: [],
    document: null,
  });
  send(text);
  events.length = 0;
  const { list } = shopping(read(), "2026-03-23", "2026-03-29");
  expect(list).toHaveLength(2);
  expect(list[0].reasons[0]).toContain("Geburtstag");
});

it("counts a packed lunch only for children in school and preserves it when planning dinners", () => {
  const { send, read } = family();
  send("Stundenplan Mia Dienstag 08:00–13:15, Sport");
  send("Stundenplan Elias Dienstag 09:00 bis 14:30, Kunst");
  send("Ferien für Mia vom 24.03. bis 31.03.");
  send("Pausenbrot diese Woche");
  expect(read().meals).toHaveLength(1);
  expect(read().meals[0]).toMatchObject({ day: "2026-03-24", slot: "Brotdose", people: 1 });
  send("Plane unser Essen für diese Woche");
  expect(read().meals.find((m) => m.slot === "Brotdose")?.people).toBe(1);
  send("Ferien für Elias am 24.03.");
  expect(read().meals.find((m) => m.slot === "Brotdose")).toBeUndefined();
  send("Ferien für Elias am 24.03. löschen");
  expect(read().meals.find((m) => m.slot === "Brotdose")?.people).toBe(1);
  send("Pausenbrot nächste Woche");
  expect(read().meals.filter((m) => m.slot === "Brotdose")).toHaveLength(2);
});
it("keeps a lunch swap scoped to the child who attends school", () => {
  const { send, read } = family();
  send("Stundenplan Mia Dienstag 08:00 bis 14:30, Kunst");
  send("Pausenbrot diese Woche");
  const lunch = read().meals[0];
  send("Tausche Dienstag Brotdose");
  expect(read().meals[0]).toMatchObject({ people: 1, forSchool: true });
  expect(read().meals[0].recipe).not.toBe(lunch.recipe);
});
