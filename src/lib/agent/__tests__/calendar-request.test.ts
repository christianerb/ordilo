import { expect, it } from "vitest";
import { calendarRange } from "../calendar-range";
import { splitCalendarTask } from "../calendar-request";
import { conversationWindow } from "../conversation";

const received = "2026-12-16T12:00:00Z";
const lookup = (question: string, answer = "Geöffnet 10:00–18:00 Uhr") =>
  conversationWindow({ question, answer, received, revision: null, webLookup: true }, null, received);

it.each([
  ["bis Freitag", "2026-12-18"],
  ["am Montag", "2026-12-21"],
  ["bis Mittwoch", "2026-12-23"],
  ["", null],
])("keeps a separate task deadline for %s", (suffix, due) => {
  const request = "Termin Sport morgen und Aufgabe Kuchen backen " + suffix;
  expect(splitCalendarTask(request, received)).toMatchObject({
    day: "2026-12-17",
    task: { title: "Kuchen backen", due },
  });
});

it.each(["bis Ende der Woche", "nächsten Montag", "am 02.03.27", "in zwei Wochen"])(
  "does not silently drop an unresolved task deadline for %s",
  (suffix) => {
    const request = "Termin Sport morgen und Aufgabe Kuchen backen " + suffix;
    expect(splitCalendarTask(request, received)?.task).toBeUndefined();
  },
);

it.each(["von 9 bis 11 Uhr", "9–11 Uhr", "9 Uhr - 11 Uhr", "von 09:00 bis 11"])(
  "retains both user-provided endpoints after a lookup for %s",
  (period) => {
    const proposed = { start: "09:00", end: "11:00" };
    expect(
      calendarRange(proposed, "Trag das bitte morgen " + period + " ein", lookup("Wo ist die Halle?"), true),
    ).toEqual(proposed);
    const previous = lookup(
      "Adresse der Halle? Wir feiern " + period,
      "Die Feier ist von 09:00 bis 11:00 Uhr.",
    );
    expect(calendarRange({ start: null, end: null }, "ja, trag das ein", previous, true, 1)).toEqual(proposed);
  },
);

it("does not mistake a house-number range for a time", () => {
  const previous = lookup("Ist die Halle am Weg 10–18?");
  expect(calendarRange({ start: "10:00", end: "18:00" }, "Ja", previous, true)).toEqual({
    start: null,
    end: null,
  });
});

it("validates the original user range across another venue lookup", () => {
  const first = { text: "Morgen von 9 bis 11 Uhr in die Halle, was kostet der Eintritt?", at: received };
  const proposal = { start: "09:00", end: "11:00" };
  const previous = (turns: (typeof first)[]) =>
    conversationWindow(
      {
        question: "Und wie ist die Adresse?",
        answer: "Geöffnet 10:00–18:00 Uhr",
        received,
        revision: null,
        webLookup: true,
        earlier: turns,
      },
      null,
      received,
    );
  const check = (turns: (typeof first)[]) =>
    calendarRange(proposal, "Ja, trag das ein", previous(turns), true, turns.length+1);
  expect(check([first])).toEqual(proposal);
  const empty = { start: null, end: null };
  expect(check([{ ...first, at: "2026-12-16T11:29:00Z" }])).toEqual(empty);
  for (const text of ["Doch nicht", "Lieber ganztägig", "Stattdessen 12:00–15:00", "Anderes Thema"]) {
    expect(check([first, { text, at: received }])).toEqual(empty);
  }
  expect(calendarRange(proposal, "Trag den Zahnarzttermin ein", previous([first]), true)).toEqual(empty);
  expect(calendarRange(empty, "Ja", previous([first]), true)).toEqual(empty);
});

it("retains a single explicit start and ignores a guessed end after a lookup", () => {
  const previous = lookup("Adresse der Halle?");
  const proposal = { start: "09:00", end: "18:00" };
  expect(calendarRange(proposal, "Trag das morgen um 9 ein", previous, true)).toEqual({ start: "09:00", end: null });
});

it("does not restore a discarded range just because the reply repeats it", () => {
  const previous = lookup("Doch nicht von 9 bis 11 Uhr", "Nicht von 09:00 bis 11:00.");
  const empty = { start: null, end: null };
  expect(calendarRange({ start: "09:00", end: "11:00" }, "Ja", previous, true, 1)).toEqual(empty);
});

it.each(["Perfecto, apúntalo", "Oui, pour demain", "すみません、登録して"])(
  "requires the same time citation independently of the reply language: %s", current => {
    const source = lookup("Samedi 14:30–16:30", "14:30–16:30");
    const empty = { start:null, end:null };
    expect(calendarRange(empty,current,source,true,1)).toEqual({start:"14:30",end:"16:30"});
    expect(calendarRange(empty,current,source,true)).toEqual(empty);
    expect(calendarRange(empty,current,source,true,2)).toEqual(empty);
    expect(calendarRange(empty,current+" 17:00",source,true,1)).toEqual(empty);
    expect(calendarRange(empty,current,lookup("14:30–16:30"),true,1)).toEqual(empty);
  });

it("does not revive a cited time across a withdrawal in any language", () => {
  const prior = conversationWindow({
    question:"Annule ça", answer:"14:30–16:30", state:"withdrawal", received, revision:null,
    earlier:[{text:"14:30–16:30",at:received}],
  },null,received);
  const empty = {start:null,end:null};
  expect(calendarRange(empty,"OK",prior,true,2)).toEqual(empty);
});
