// @vitest-environment node
import { expect, it } from "vitest";
import { checkedUploadEvent } from "../upload-event";

const evidence = {
  language: "de", heading: 0, date: 1, time: 1, venue: "Klettergarten Waldtal", address: "Waldstr. 17-19",
  additional: { label: "Abholen", clock: "17 15", marksEnd: true }, note: "Bitte Sportsachen anziehen.",
};
const invitation = ["Einladung zum 8. Geburtstag!", "12. März 2027, 14:30 Uhr", "Klettergarten Waldtal Abholen",
  "(Waldstr.", "17-19) 17 15", "Bitte Sportsachen anziehen."];
function read(choices: string[], input = evidence) {
  return checkedUploadEvent(input, choices, choices.map(text => ({ text })));
}

it("rejoins literal address fragments and distinguishes a later pickup from the start", () => {
  expect(read(invitation)).toMatchObject({
    title: invitation[0], location: "Klettergarten Waldtal, Waldstr. 17-19",
    day: "2027-03-12", start: "14:30", additional: { time: "17:15", marksEnd: true }, note: invitation[5],
  });
});

it.each(["Die Feier fällt aus.", "Neuer Termin am 14. März 2027", "Abgesagt"])(
  "blocks a proposal contradicted by %s", correction => {
    expect(read([...invitation, correction])).toBeUndefined();
  });

it("never guesses missing text or a pickup from unrelated digits", () => {
  const fabricated = { ...evidence, address: "Rosenweg 3", venue: "Zirkus", note: "Schuhe mitbringen" };
  const clean = read(invitation.map(line => line.replace(" Abholen", "")), fabricated);
  expect(clean).toMatchObject({ day: "2027-03-12", start: "14:30" });
  expect(clean?.location).toBeUndefined();
  expect(clean?.note).toBeUndefined();
  expect(clean?.additional).toBeUndefined();
  expect(read(invitation, { ...evidence, heading: 77 })).toBeUndefined();
});

it.each(["117 15", "17 150", "24 15", "12 30"])("omits a malformed or earlier pickup %s", digits => {
  const lines = invitation.map(line => line.replace("17 15", digits));
  const additional = { ...evidence.additional, clock: digits.length > 5 ? "17 15" : digits };
  expect(read(lines, { ...evidence, additional })?.additional).toBeUndefined();
});

it.each(["pl-PL", "fi-FI", "el-GR", "sv-SE", "ja-JP", "ar-EG"])(
  "verifies Gregorian dates and digits from the source locale %s", language => {
    const date = new Intl.DateTimeFormat(language, { calendar: "gregory", timeZone: "UTC",
      day: "numeric", month: "long", year: "numeric" }).format(new Date("2027-03-12"));
    const lines = [invitation[0], date + ", 14:30"];
    expect(read(lines, { ...evidence, language })).toMatchObject({ day: "2027-03-12", start: "14:30" });
  });

it("accepts mixed numeral systems independently of the source locale", () => {
  const lines = [invitation[0], "١٢ مارس ٢٠٢٧, ١٤:٣٠"];
  expect(read(lines, { ...evidence, language: "ar" })).toMatchObject({ day: "2027-03-12", start: "14:30" });
});

it("keeps entry time as a side note and refuses conflicting dates in the source language", () => {
  const lines = ["Warsztaty", "12 marca 2027, 14:30", "Wejście 14:00"];
  const entry = { ...evidence, language: "pl", additional: { label: "Wejście", clock: "14:00", marksEnd: false } };
  expect(read(lines, entry)).toMatchObject({ day: "2027-03-12", start: "14:30", additional: { time: "14:00", marksEnd: false } });
  expect(read([...lines, "13 marca 2027"], entry)).toBeUndefined();
});
