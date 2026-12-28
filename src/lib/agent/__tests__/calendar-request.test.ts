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
    expect(calendarRange({ start: null, end: null }, "ja, trag das ein", previous, true)).toEqual(proposed);
  },
);

it("does not mistake a house-number range for a time", () => {
  const previous = lookup("Ist die Halle am Weg 10–18?");
  expect(calendarRange({ start: "10:00", end: "18:00" }, "Ja", previous, true)).toEqual({
    start: null,
    end: null,
  });
});
