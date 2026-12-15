import { expect, it } from "vitest";
import { verifyDocumentAnswer } from "../document-evidence";
import { acceptedNaturalAnswer } from "../chat";
import type { ToolContext } from "../tools";

const id = "10000000-0000-4000-8000-000000000001";
const now = new Date("2026-12-15T12:00:00Z");
function check(question: string, title: string, quote: string, text: string) {
  return verifyDocumentAnswer({
    state: "answered", claims: [{ document_id: id, page_number: 1, quote, text }],
  }, [{documentId: id, title, page: 1, text: quote}], ["Alex", "Marie"], question, { today: now });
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
  ["Alex Beispiel", "Marie Beispiel"], "Wo habe ich meinen Master gemacht?", { today: now, speaker: "Alex Beispiel" });
  expect(result).toHaveProperty("error");
});

it("distinguishes a different person's document from the speaker's own answer", () => {
  const quote = "Marie hat den Master an der Beispielhochschule gemacht.";
  const result = verifyDocumentAnswer({ state: "answered", claims: [
    { text: quote, document_id: id, page_number: 1, quote },
  ] }, [{ documentId: id, title: "Masterzeugnis Marie", page: 1, text: quote }],
  ["Alex", "Marie"], "Wo habe ich meinen Master gemacht?", { today: now, speaker: "Alex" });
  expect(result).toMatchObject({ state: "partial", text: expect.stringMatching(/Marie.*\?/s) });
});

it("allows attribution to the verified speaker", () => {
  const quote = "Marie hat den Master an der Beispielhochschule gemacht.";
  const result = verifyDocumentAnswer({ state: "answered", claims: [
    { text: "Du hast den Master an der Beispielhochschule gemacht.", document_id: id, page_number: 1, quote },
  ] }, [{ documentId: id, title: "Masterzeugnis Marie", page: 1, text: quote }],
  ["Alex", "Marie"], "Wo habe ich meinen Master gemacht?", { today: now, speaker: "Marie" });
  expect(result).toHaveProperty("state", "answered");
});

it("does not mistake a contact for the holder of a diploma", () => {
  const quote = "Marie hat den Master in Berlin gemacht. Kontakt Alex.";
  const verify = (text: string) => verifyDocumentAnswer({ state: "answered", claims: [
    { text, document_id: id, page_number: 1, quote },
  ] }, [{ documentId: id, title: "Masterzeugnis Marie", page: 1, text: quote }],
  ["Alex", "Marie"], "Wo habe ich meinen Master gemacht?", { today: now, speaker: "Alex" });
  expect(verify("Du hast deinen Master in Berlin gemacht.")).toHaveProperty("error");
  expect(verify("Marie hat den Master in Berlin gemacht.")).toMatchObject({
    state: "partial", text: expect.stringMatching(/Marie.*\?/s),
  });
});

it("does not borrow a payment date for a collection time", () => {
  expect(check("Wann ist die Abholung?", "Termin",
    "Abholung um 18:30 Uhr. Nachzahlung am 15.12.2026.", "Die Abholung ist heute um 18:30 Uhr.")).toHaveProperty("error");
});

it("does not borrow a date from a second source during rewriting", () => {
  const claim = "Die Abholung ist um 18:30 Uhr.";
  const context = { documentAnswer: { state: "answered", text: claim, sources: [
    { quote: "Abholung um 18:30 Uhr." }, { quote: "Nachzahlung am 15.12.2026." },
  ] } } as unknown as ToolContext;
  expect(acceptedNaturalAnswer(claim + " Das ist heute.", context, [], now)).toBeNull();
});

it.each(["\n", " "])("does not join separate rows even if the quote uses %j", (separator) => {
  const page = "Abholung um 18:30 Uhr\nNachzahlung am 15.12.2026";
  expect(verifyDocumentAnswer({ state: "answered", claims: [
    { text: "Die Abholung ist heute um 18:30 Uhr.", document_id: id, page_number: 1, quote: page.replace("\n", separator) },
  ] }, [{ documentId: id, title: "Termine", page: 1, text: page }],
  [], "Wann ist die Abholung?", { today: now })).toHaveProperty("error");
});

it("checks the page for a holder even when a short quote omits the names", () => {
  const page = "Name Marie\nMaster in Berlin\nKontakt Alex";
  expect(verifyDocumentAnswer({ state: "answered", claims: [
    { text: "Du hast deinen Master in Berlin gemacht.", document_id: id, page_number: 1, quote: "Master in Berlin" },
  ] }, [{ documentId: id, title: "Masterzeugnis", page: 1, text: page }],
  ["Alex", "Marie"], "Wo habe ich meinen Master gemacht?", { today: now, speaker: "Alex" })).toHaveProperty("error");
});

it("distinguishes a named contact from the person who earned the degree", () => {
  const quote = "Marie hat den Master in Berlin gemacht. Kontakt Alex.";
  const verify = (text: string, question: string) => verifyDocumentAnswer({ state: "answered", claims: [
    { text, document_id: id, page_number: 1, quote },
  ] }, [{ documentId: id, title: "Masterzeugnis Marie", page: 1, text: quote }],
  ["Alex", "Marie"], question, { today: now, speaker: "Marie" });
  expect(verify("Alex hat den Master in Berlin gemacht.", "Wo hat Alex den Master gemacht?")).toHaveProperty("error");
  expect(verify("Marie hat den Master in Berlin gemacht.", "Wo habe ich meinen Master gemacht?")).toHaveProperty("state", "answered");
  expect(verify("Du hast den Master in Berlin gemacht.", "Wo habe ich meinen Master gemacht?")).toHaveProperty("state", "answered");
});

it("does not use a standalone payment date as proof of today's collection", () => {
  expect(check("Wann ist die Abholung?", "Termine", "Nachzahlung am 15.12.2026.", "Die Abholung ist heute.")).toHaveProperty("error");
});

it("keeps contact names available for contact questions", () => {
  expect(check("Wer ist die Kontaktperson?", "Masterzeugnis Marie",
    "Marie hat den Master in Berlin gemacht. Kontakt Alex.", "Alex ist die Kontaktperson.")).toHaveProperty("state", "answered");
});

it.each(["Kontakt:\nAlex.", "Alex hat den Master in Bremen gemacht."])("keeps claims with the named holder despite %s", extra => {
  const quote = "Marie hat den Master in Berlin gemacht.";
  const page = { documentId: id, title: "Zeugnisse", page: 1, text: quote + "\n" + extra };
  const verify = (name: string) => verifyDocumentAnswer({ state: "answered", claims: [
    { text: name + " hat den Master in Berlin gemacht.", document_id: id, page_number: 1, quote },
  ] }, [page], ["Alex", "Marie"], "Wo hat " + name + " den Master gemacht?", { today: now });
  expect(verify("Alex")).toHaveProperty("error");
  expect(verify("Marie")).toHaveProperty("state", "answered");
});

it("checks a short time answer against the event in the question", () => {
  expect(check("Wann ist die Abholung?", "Termin", "Abholung am 15.12.2026 um 18:30 Uhr.",
    "Heute um 18:30 Uhr.")).toHaveProperty("state", "answered");
  expect(check("Wann ist die Abholung?", "Termin", "Abholung um 18:30 Uhr | Nachzahlung am 15.12.2026",
    "Die Abholung ist heute um 18:30 Uhr.")).toHaveProperty("error");
  expect(check("Wann ist die Abholung?", "Termin", "Nachzahlung Marie am 15.12.2026",
    "Die Abholung von Marie ist heute.")).toHaveProperty("error");
});

it("does not use a shared document's title to assign a nameless quote", () => {
  const page = { documentId: id, title: "Zeugnisse Alex", page: 1, text: "Marie: Master in Berlin\nAlex: Master in Bremen" };
  expect(verifyDocumentAnswer({ state: "answered", claims: [
    { text: "Du hast den Master in Berlin gemacht.", document_id: id, page_number: 1, quote: "Master in Berlin" },
  ] }, [page], ["Alex", "Marie"], "Wo habe ich meinen Master gemacht?", { today: now, speaker: "Alex" })).toHaveProperty("error");
});

it.each(["Wann genau ist die Abholung?", "Wann ist denn die Abholung?"])("allows a concise answer to %s", question => {
  expect(check(question, "Termin", "Abholung am 15.12.2026 um 18:30 Uhr.",
    "Heute um 18:30 Uhr.")).toHaveProperty("state", "answered");
});

it("does not move another member's fees into the applicant's section", () => {
  const page = { documentId: id, title: "Anmeldung", page: 1, text: "Vorname Alex\nBeitrag 25 €\nMarie\nBeitrag 50 €" };
  const verify = (amount: number, question: string) => verifyDocumentAnswer({ state: "answered", claims: [
    { text: `Für Alex beträgt der Beitrag ${amount} €.`, document_id: id, page_number: 1, quote: `Beitrag ${amount} €` },
  ] }, [page], ["Alex", "Marie"], question);
  expect(verify(50, "Wie hoch ist der Beitrag?")).toHaveProperty("error");
  expect(verify(50, "Wie hoch ist der Beitrag für Alex?")).toHaveProperty("error");
  expect(verify(25, "Wie hoch ist der Beitrag für Alex?")).toHaveProperty("state", "answered");
  expect(verify(25, "Wie hoch ist der Beitrag für Marie?")).toHaveProperty("error");
});
