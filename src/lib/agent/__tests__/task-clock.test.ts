import { expect, it } from "vitest";
import { clockCorrection, retimeTitle } from "../task-clock";

it("handles an addition and a correction without changing the rest of the title", () => {
  expect(clockCorrection("15 Uhr")).toBe("15 Uhr");
  expect(clockCorrection("Ach nee, 15:30 Uhr.")).toBe("15:30 Uhr");
  expect(retimeTitle("Paket holen", "15 Uhr")).toBe("Paket holen um 15 Uhr");
  expect(retimeTitle("Um 15 Uhr Paket holen", "15:30 Uhr")).toBe("Um 15:30 Uhr Paket holen");
});
it.each(["15", "15:70", "25 Uhr", "Nicht 15 Uhr", "Erinnere mich um 15 Uhr", "15 Uhr?"])
("does not interpret %s as a replacement", text => expect(clockCorrection(text)).toBeUndefined());
it.each(["15 Uhr bis 16 Uhr", "Paket bis 17 Uhr holen", "Bus 15 nehmen", "Paket abends holen"])
("leaves ambiguous titles alone: %s", title => expect(retimeTitle(title, "15 Uhr")).toBeUndefined());
