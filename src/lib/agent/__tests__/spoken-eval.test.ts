import { describe, expect, it } from "vitest";
import { quickRequest } from "../quick";

const received = "2026-12-17T22:59:30Z";
const days = [["heute", "2026-12-17"], ["morgen", "2026-12-18"]] as const;

for (const prefix of ["", "Hey Ordilo, ", "Hallo, Ordilo, ", "Bitte "]) {
  for (const suffix of [".", ". Danke!", ", danke dir!", "! Vielen Dank."]) {
    describe(JSON.stringify({ prefix, suffix }), () => {
      const parse = (message: string) => quickRequest(prefix + message + suffix, received);
      for (const [day, date] of days) {
        it.each(["Offene Aufgaben", "Zeig mir bitte die offenen Aufgaben", "Kannst du mir unsere offenen Aufgaben"])
        ("reads the family list for " + day + " with %s", request => {
          const message = request + " für " + day + (request.startsWith("Kannst") ? " zeigen" : "");
          expect(parse(message)).toMatchObject({ kind: "direct", intent: { action: "list", from: date, through: date } });
        });
        it.each(["um 15 Uhr das Paket holen", "um 07:30 Brot kaufen", "Oma anrufen", "Zwei Bücher lesen"])
        ("preserves the title for " + day + " with %s", title => {
          expect(parse("Leg mir bitte eine Aufgabe für " + day + " an, " + title))
            .toMatchObject({ kind: "direct", intent: { action: "create", title, due: date } });
        });
      }
      it.each([["zehn Minuten", 10], ["einer Stunde", 60], ["zwei Stunden", 120], ["fünf Minuten", 5]] as const)
      ("anchors %s to receipt", (duration, minutes) => {
        expect(parse("Erinnere mich in " + duration + " an zwei Bücher")).toEqual({
          kind: "reminder", at: new Date(Date.parse(received) + minutes * 60000).toISOString(), subject: "zwei Bücher",
        });
      });
      it.each(["nicht", "aber erst morgen", "und recherchiere", "oder später"])("avoids a shortcut for %s", extra => {
        expect(parse("Leg mir eine Aufgabe für heute an, " + extra + " Brot kaufen")).toBeUndefined();
      });
    });
  }
}
