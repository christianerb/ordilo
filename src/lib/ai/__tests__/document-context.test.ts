import { expect, it } from "vitest";
import { verifyDocumentAnswer } from "../document-evidence";
import { acceptedNaturalAnswer } from "../chat";
import type { ToolContext } from "../tools";

const id = "10000000-0000-4000-8000-000000000001";
const now = new Date("2026-12-15T12:00:00Z");
function check(question: string, title: string, quote: string, text: string) {
  return verifyDocumentAnswer({
    state: "answered", claims: [{ document_id: id, page_number: 1, quote, text }],
  }, [{documentId: id, title, page: 1, text: quote}], ["Alex", "Marie"], question, now);
}

it("rejects attributing a sibling's diploma to the speaker via a possessive", () => {
  const result = check("Wo habe ich meinen Master gemacht?", "Masterzeugnis Marie",
    "Marie hat den Master an der Beispielhochschule gemacht.", "Du hast deinen Master an der Beispielhochschule gemacht.");
  expect(result).toHaveProperty("error");
});

it("rejects turning a historical collection time into a current appointment", () => {
  const text = "Die Abholung war für 18:30 Uhr vereinbart.";
  const result = check("Wann sollten wir den Tisch abholen?", "Abholung vom August", "Abholung um 18:30 Uhr.", text);
  if ("error" in result) throw new Error(result.error);
  const context = { documentAnswer: result, speakerName: "Alex", documentQuestion: "Wann sollten wir den Tisch abholen?" } as ToolContext;
  expect(acceptedNaturalAnswer(text + " Dann seid ihr für heute Abend verabredet.", context, [], now)).toBeNull();
});

it("rejects the wrong named person on an explicit question", () => {
  expect(check("Wo hat Alex den Master gemacht?", "Masterzeugnis Marie",
    "Marie hat den Master an der Beispielhochschule gemacht.", "Marie hat den Master an der Beispielhochschule gemacht.")).toHaveProperty("error");
});

it("rejects an invented time when the stamp only contains a date", () => {
  expect(check("Um wie viel Uhr genau?", "Rückgabe", "Rückgabe 22. Sep. 2020", "Rückgabe ist um 14:30 Uhr.")).toHaveProperty("error");
});

it("does not turn a relative day in a message into an appointment today", () => {
  expect(check("Wann sollten wir den Tisch abholen?", "Alte Nachricht",
    "Abholung heute Abend um 18:30 Uhr.", "Ihr seid heute Abend um 18:30 Uhr verabredet.")).toHaveProperty("error");
});

it("allows today when the quoted calendar date matches Berlin time", () => {
  expect(check("Wann ist die Abholung?", "Termin",
    "Abholung am 15.12.2026 um 18:30 Uhr.", "Die Abholung ist heute um 18:30 Uhr.")).toHaveProperty("state", "answered");
});

it("keeps a named person's own diploma answerable", () => {
  expect(check("Wo hat Marie ihren Abschluss gemacht?", "Masterzeugnis Marie",
    "Marie hat den Master an der Beispielhochschule gemacht.", "Marie hat den Master an der Beispielhochschule gemacht.")).toHaveProperty("state", "answered");
});

it("recognizes first names in a diploma when profiles have full names", () => {
  const quote = "Masterurkunde für Marie an der Beispielhochschule.";
  const result = verifyDocumentAnswer({ state: "answered", claims: [
    { text: "Du hast den Master an der Beispielhochschule gemacht.", document_id: id, page_number: 1, quote },
  ] }, [{ documentId: id, title: "Masterzeugnis Marie", page: 1, text: quote }],
  ["Alex Beispiel", "Marie Beispiel"], "Wo habe ich meinen Master gemacht?", now, undefined, "Alex Beispiel");
  expect(result).toHaveProperty("error");
});

it("distinguishes a different person's document from the speaker's own answer", () => {
  const quote = "Marie hat den Master an der Beispielhochschule gemacht.";
  const result = verifyDocumentAnswer({ state: "answered", claims: [
    { text: quote, document_id: id, page_number: 1, quote },
  ] }, [{ documentId: id, title: "Masterzeugnis Marie", page: 1, text: quote }],
  ["Alex", "Marie"], "Wo habe ich meinen Master gemacht?", now, undefined, "Alex");
  expect(result).toMatchObject({ state: "partial", text: expect.stringMatching(/Marie.*\?/s) });
});

it("allows attribution to the verified speaker", () => {
  const quote = "Marie hat den Master an der Beispielhochschule gemacht.";
  const result = verifyDocumentAnswer({ state: "answered", claims: [
    { text: "Du hast den Master an der Beispielhochschule gemacht.", document_id: id, page_number: 1, quote },
  ] }, [{ documentId: id, title: "Masterzeugnis Marie", page: 1, text: quote }],
  ["Alex", "Marie"], "Wo habe ich meinen Master gemacht?", now, undefined, "Marie");
  expect(result).toHaveProperty("state", "answered");
});
