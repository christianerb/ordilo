import { reportedFact } from "@/lib/ai/evals/location-baseline";
import { expect, it } from "vitest";
import { collectivePlacement, locationAnchor } from "../household-location";

it("routes clear shared placement to the household classifier", () => {
  for (const text of [
    "Für Rodelseil haben wir jetzt einen festen Platz im Bastelschrank.",
    "Unser fester Platz für den Zauberhut ist im Schuhschrank.",
    "Wir bewahren Fahrradtaschen immer in der großen Truhe auf.",
    "Bei uns ist der Aufbewahrungsort für Vogelhaus in der Garderobe.",
    "Falls du mal suchst, Rasentrimmer findest du im Kellerregal.",
  ]) expect(collectivePlacement(text)).toBe(true);
  for (const text of [
    "Für Schlitten haben wir jetzt einen festen Platz im Keller?",
    "Unser fester Platz für Schlitten ist nicht im Keller.",
    "Ich habe jetzt einen festen Platz im Büro.",
    "Wir bewahren das nur privat im Schrank auf.",
  ]) expect(collectivePlacement(text)).toBe(false);
});

it("limits location matching to a single explicit item", () => {
  expect(locationAnchor("Wo fnde ich Faschingskostüme?")).toBe("Faschingskostüme");
  expect(locationAnchor("Wo ist die Tasche?")).toBe("Tasche");
  expect(locationAnchor("Ich suche Schokolade")).toBeUndefined();
  expect(locationAnchor("Wo finde ich günstige Masken?")).toBeUndefined();
  expect(locationAnchor("Wo finde ich Bo und Ida?")).toBeUndefined();
});

it("recognizes a search after a statement of need without turning a purchase into a lookup", () => {
  expect(locationAnchor("Ich brauch Reisestecker, wo muss ich gucken?")).toBe("Reisestecker");
  expect(locationAnchor("Ich brauche die Taschenlampe. Wo soll ich nachsehen?")).toBe("Taschenlampe");
  expect(locationAnchor("Wo haben wir die Lupe verstaut?")).toBe("Lupe");
  expect(locationAnchor("Ich brauche Reisestecker, wo kann ich kaufen?")).toBeUndefined();
  expect(locationAnchor("Ich brauche die Schere, bitte kaufen.")).toBeUndefined();
});

it("distinguishes statements from questions before dispatching a memory lookup", () => {
  expect(reportedFact("Die Regenjacken hängen im Schuppen.")).toBe(true);
  expect(reportedFact("Ayla geht freitags um 14 Uhr zum Fechten.")).toBe(true);
  expect(reportedFact("Die Regenjacken hängen im Schuppen?")).toBe(false);
  expect(reportedFact("Ayla geht freitags um 14 Uhr zum Fechten?")).toBe(false);
});
