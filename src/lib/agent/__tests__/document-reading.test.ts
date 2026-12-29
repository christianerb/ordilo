// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/chat-client", () => ({ chatClient: () => ({ responses: { create } }) }));
import { passages } from "../document-answer";
import { checkReading, documentQuote, readDocument, readerPages, type DocumentLine, type DocumentReading } from "../document-reading";

type Entry = DocumentReading["dates"][number];
const lines = (...values: string[]): DocumentLine[] => values.map(text => ({ text, page: 1 }));
const entry = (day: string, dayQuote: string, start: string | null = null, timeQuote: string | null = null, end: string | null = null,
  clock: Entry["clock"] = start ? "clear" : "none"): Entry => ({ day, dayQuote, clock, start, end, timeQuote });
const valid = (...dates: Entry[]): DocumentReading => ({ status: "valid", statusQuote: null, dates });
const state = (status: DocumentReading["status"], statusQuote: string | null): DocumentReading => ({ status, statusQuote, dates: [] });
const invitation = "Der Elternabend findet am 12.01.2027 um 19:30 Uhr statt.";
const evening = valid(entry("2027-01-12", "am 12.01.2027", "19:30", "um 19:30 Uhr"));

describe("an appointment needs a matching quote", () => {
  it.each([
    [invitation, "12.01.2027", "um 19:30 Uhr"],
    ["Elternabend am 12.01.2027 um 19.30 Uhr", "12.01.2027", "19.30 Uhr"],
    ["Elternabend am Dienstag, den 12. Januar 2027 um 19:30 Uhr", "Dienstag, den 12. Januar 2027", "19:30 Uhr"],
    ["Elternabend: 12.01.2027, 19:30 Uhr", "12.01.2027", "19:30 Uhr"],
    ["Elternabend 12.1.27 um 19:30 Uhr", "12.1.27", "19:30 Uhr"],
    ["Elternabend 12.01.2027 / 19:30 Uhr", "12.01.2027", "19:30 Uhr"],
    ["Elternabend 2027-01-12, 19:30", "2027-01-12", "19:30"],
    ["Parents' evening on January 12, 2027 at 7:30 pm", "January 12, 2027", "7:30 pm"],
    ["Réunion le 12 janvier 2027 à 19h30", "12 janvier 2027", "19h30"],
    ["Reunión el 12 de enero de 2027 a las 19:30", "12 de enero de 2027", "19:30"],
  ])("accepts a printed date in any common form: %s", (text, dayQuote, timeQuote) => {
    expect(checkReading(valid(entry("2027-01-12", dayQuote, "19:30", timeQuote)), lines(text), true))
      .toMatchObject({ kind: "date", day: "2027-01-12", start: "19:30", end: null });
  });

  it.each([
    ["von 14:30 bis 16:30 Uhr", "14:30", "16:30"], ["von 14:30 Uhr bis 16:30 Uhr", "14:30", "16:30"],
    ["de 14h30 à 16h30", "14:30", "16:30"], ["from 2:30 pm to 4:30 pm", "14:30", "16:30"],
    ["from 2:30 p.m. to 4:30", "14:30", "16:30"], ["2:30–4:30 PM", "14:30", "16:30"], ["14.30–16.30 Uhr", "14:30", "16:30"],
    ["dalle 14:30 alle 16:30", "14:30", "16:30"], ["12:15 to 1:15 a.m.", "00:15", "01:15"], ["2 to 4 pm", "14:00", "16:00"],
    ["Beginn: 14:30 Uhr, Ende: 16:30 Uhr", "14:30", "16:30"],
  ])("checks both ends of a range: %s", (range, start, end) => {
    const source = lines("Fest 10.01.2027 " + range);
    expect(checkReading(valid(entry("2027-01-10", "10.01.2027", start, range, end)), source, true)).toMatchObject({ kind: "date", start, end });
    expect(checkReading(valid(entry("2027-01-10", "10.01.2027", start, range)), source, true)).toEqual({ kind: "ask", missing: "time" });
    expect(checkReading(valid(entry("2027-01-10", "10.01.2027", start, range, "23:00")), source, true)).toEqual({ kind: "ask", missing: "time" });
  });

  it("combines a day and a time from separate lines", () => {
    expect(checkReading(valid(entry("2027-01-10", "Datum: 10.01.2027", "14:30", "Uhrzeit: 14:30–16:30 Uhr", "16:30")),
      lines("Datum: 10.01.2027", "Uhrzeit: 14:30–16:30 Uhr"), true))
      .toEqual({ kind: "date", day: "2027-01-10", start: "14:30", end: "16:30", quote: "Datum: 10.01.2027 … Uhrzeit: 14:30–16:30 Uhr", caution: undefined });
  });

  it("keeps an all-day event only when no time is printed", () => {
    const day = valid(entry("2027-01-10", "10.01.2027"));
    expect(checkReading(day, lines("Schulfest am 10.01.2027.", "Die Uhrzeit steht noch nicht fest.", "Seite 1 von 2"), true))
      .toMatchObject({ kind: "date", start: null, end: null });
    for (const time of ["um 18:30 Uhr", "um acht Uhr", "at noon", "à midi", "at half past six", "um acht", "a las ocho"])
      expect(checkReading(day, lines("Schulfest am 10.01.2027 " + time), true)).toEqual({ kind: "ask", missing: "time" });
  });
});

describe("a wrong claim never becomes a proposal", () => {
  it.each([
    ["Datum: 10.01.2027", "Uhrzeit: 14:30–16:30 Uhr"], ["Uhrzeit: 14.30 Uhr", "Datum: 10.01.2027"],
    ["Datum: 10.01.2027", "Ort: Aula", "14:30 Uhr"], ["Schulfest am 10.01.2027", "um", "14 Uhr"],
    ["Datum: 10.01.2027", "Ort: Aula", "Raum: 2", "Klasse: 3b", "Beginn: 14:30"],
    ["Date: 10.01.2027", "Place: hall", "Room: 2", "Class: 3b", "Time: 2 pm"],
    ["Datum:", "10.01.2027", "Uhrzeit:", "14:30"],
  ])("does not drop a time printed on its own line: %s, %s", (...text) => {
    expect(checkReading(valid(entry("2027-01-10", "10.01.2027")), lines(...text), true)).toEqual({ kind: "ask", missing: "time" });
  });
  it("keeps an all-day event despite office hours elsewhere", () => {
    expect(checkReading(valid(entry("2027-01-10", "10.01.2027")),
      lines("Schulfest am 10.01.2027", "Wir freuen uns auf Sie.", "Bitte Kuchen mitbringen.", "Das Sekretariat hilft gern.", "Bürozeiten: 8:00 bis 12:00 Uhr"), true))
      .toMatchObject({ kind: "date", start: null });
  });
  it("asks when the quote leaves out an end printed on the next line", () => {
    const source = lines("Datum: 10.01.2027", "Beginn: 14:30 Uhr", "Ende: 16:30 Uhr");
    expect(checkReading(valid(entry("2027-01-10", "10.01.2027", "14:30", "14:30 Uhr")), source, true)).toEqual({ kind: "ask", missing: "time" });
    expect(checkReading(valid(entry("2027-01-10", "10.01.2027", "14:30", "14:30 Uhr Ende: 16:30 Uhr", "16:30")), source, true))
      .toMatchObject({ kind: "date", start: "14:30", end: "16:30" });
  });
  it.each<[string, DocumentReading]>([
    ["invented quote", valid(entry("2027-01-13", "am 13.01.2027", "19:30", "um 19:30 Uhr"))],
    ["day differs from its quote", valid(entry("2027-01-13", "am 12.01.2027", "19:30", "um 19:30 Uhr"))],
    ["shortened year", valid(entry("2020-01-12", "12.01.20", "19:30", "um 19:30 Uhr"))],
    ["shortened day", valid(entry("2027-01-02", "2.01.2027", "19:30", "um 19:30 Uhr"))],
    ["quote without a year", valid(entry("2027-01-12", "am 12.01.", "19:30", "um 19:30 Uhr"))],
    ["two different dates", valid(entry("2027-01-12", "am 12.01.2027"), entry("2027-01-19", "am 19.01.2027"))],
    ["no date", valid()],
  ])("asks for the day: %s", (_, claim) => {
    expect(checkReading(claim, lines(invitation), true)).toEqual({ kind: "ask", missing: "day" });
  });
  it.each<[string, Entry]>([
    ["time differs from its quote", entry("2027-01-12", "am 12.01.2027", "18:30", "um 19:30 Uhr")],
    ["invented time", entry("2027-01-12", "am 12.01.2027", "18:30", "um 18:30 Uhr")],
    ["missing quote", entry("2027-01-12", "am 12.01.2027", "19:30")],
    ["invented end", entry("2027-01-12", "am 12.01.2027", "19:30", "um 19:30 Uhr", "21:00")],
    ["ignored time", entry("2027-01-12", "am 12.01.2027")],
    ["unreadable time", entry("2027-01-12", "am 12.01.2027", null, null, null, "unclear")],
    ["date read as a time", entry("2027-01-12", "am 12.01.2027", "12:01", "12.01.2027")],
  ])("asks for the time: %s", (_, claim) => {
    expect(checkReading(valid(claim), lines(invitation), true)).toEqual({ kind: "ask", missing: "time" });
  });

  it.each([
    ["am 10.01.2027 um 18:00 oder 19:00 Uhr", "um 18:00", "18:00"], ["am 10.01.2027 um 18:00 oder 19:00 Uhr", "19:00 Uhr", "19:00"],
    ["am 10.01.2027 um 16 Uhr / 17 Uhr", "16 Uhr", "16:00"], ["am 10.01.2027 um 16 Uhr / 17 Uhr", "17 Uhr", "17:00"],
    ["am 10.01.2027 von 18:30 bis 16:00 Uhr", "18:30", "18:30"], ["am 10.01.2027 um 9 Uhr bis Mittag", "um 9 Uhr", "09:00"],
    ["am 10.01.2027 um 9 Uhr bis Mittag", "um 9 Uhr bis Mittag", "09:00"], ["am 10.01.2027 von 09:00 bis 14", "von 09:00 bis 14", "09:00"],
    ["am 10.01.2027 at 2 pm or 3 pm", "at 2 pm or 3 pm", "14:00"], ["am 10.01.2027 um 16:309", "um 16:30", "16:30"],
    ["10.01.2027 at 7:30 pm", "7:30", "07:30"], ["10.01.2027 at 7:30 p.m.", "at 7:30 p", "07:30"], ["10.01.2027 at 12:15 am", "12:15", "12:15"],
  ])("sees an alternative or an end the quote left out: %s as %s", (text, quote, start) => {
    expect(checkReading(valid(entry("2027-01-10", "10.01.2027", start, quote)), lines(text), true)).toEqual({ kind: "ask", missing: "time" });
  });
  it.each([
    ["von 14:30 bis 16:30 Uhr", "16:30 Uhr", "16:30"], ["von 14 bis 16 Uhr", "16 Uhr", "16:00"], ["14:30–16:30 Uhr", "16:30 Uhr", "16:30"],
    ["from 2:30 to 4:30 pm", "4:30 pm", "16:30"], ["de 14h30 à 16h30", "16h30", "16:30"], ["bis 16:30 Uhr", "16:30 Uhr", "16:30"],
    ["Beginn 14:30 Uhr, Ende: 16:30 Uhr", "16:30 Uhr", "16:30"], ["zwischen 14:30 und 16:30 Uhr", "16:30 Uhr", "16:30"],
    ["zwischen 14:30 und 16:30 Uhr", "14:30", "14:30"], ["um 14:30 Uhr und 16:30 Uhr", "14:30 Uhr", "14:30"],
  ])("does not take one end of %s as the start: %s", (range, quote, start) => {
    expect(checkReading(valid(entry("2027-01-10", "10.01.2027", start, quote)), lines("Termin am 10.01.2027 " + range), true))
      .toEqual({ kind: "ask", missing: "time" });
  });
  it.each(["vom 10.01.2027 bis 12.01.2027", "vom 10.01. bis 12.01.2027", "vom 10. bis zum 12.01.2027", "10.–12.01.2027", "10. Januar – 12.01.2027",
    "January 10 to 12.01.2027"])("does not start an event on its last day: %s", text => {
    expect(checkReading(valid(entry("2027-01-12", "12.01.2027")), lines("Klassenfahrt " + text), true)).toEqual({ kind: "ask", missing: "day" });
  });
  it("still takes the last day as a deadline", () => {
    expect(checkReading(valid(entry("2027-01-12", "12.01.2027")), lines("Anmeldung vom 10.01. bis 12.01.2027"), false)).toMatchObject({ day: "2027-01-12" });
  });
  it.each(["Elternabend 3. Klasse – 12.01.2027 – 19:30 Uhr", "Elternabend Klasse 3b - 12.01.2027, 19:30 Uhr", "Elternabend 12. Januar 2027 – 19:30 Uhr",
    "Elternabend 12.01.27 – 19:30 Uhr", "Elternabend am 12.01.2027 um 19:30 Uhr und danach 2 Lieder"])("keeps a dash that joins no range: %s", text => {
    const dayQuote = /12\.(?:01\.(?:2027|27)| Januar 2027)/u.exec(text)![0];
    expect(checkReading(valid(entry("2027-01-12", dayQuote, "19:30", "19:30 Uhr")), lines(text), true)).toMatchObject({ kind: "date", start: "19:30" });
  });
  it("keeps a time before the German word am", () => {
    expect(checkReading(valid(entry("2027-01-10", "10.01.2027", "09:30", "um 9:30")), lines("Fest um 9:30 am 10.01.2027"), true))
      .toMatchObject({ kind: "date", start: "09:30" });
  });
  it.each(["Einlass 18:00 Uhr, Beginn 19:00 Uhr", "18:00 Uhr Einlass 19:00 Uhr", "18:00 Uhr und 19:00 Uhr"])(
    "never makes one event out of two separate times: %s", times => {
      expect(checkReading(valid(entry("2027-01-10", "10.01.2027", "18:00", times, "19:00")), lines("Konzert 10.01.2027 " + times), true))
        .toEqual({ kind: "ask", missing: "time" });
    });
  it.each(["bis 01.02.2027 oder 02.02.2027", "bis 01.02.2027 oder bis 02.02.2027", "bis 01.02.2027 / 02.02.2027", "31.01.2027 oder 01.02.2027",
    "31. oder 01.02.2027", "vom 01.02.2027 bis zum 03.02.2027", "01.02.2027 or February 3, 2027"])(
    "sees another day next to the quote: %s", text => {
      expect(checkReading(valid(entry("2027-02-01", "01.02.2027")), lines(text), false)).toEqual({ kind: "ask", missing: "day" });
    });
  it("does not join text across pages", () => {
    const source = [{ text: "Fest am 10.01.", page: 1 }, { text: "2027 in der Aula", page: 2 }];
    expect(checkReading(valid(entry("2027-01-10", "10.01. 2027")), source, true)).toEqual({ kind: "ask", missing: "day" });
  });
});

describe("a cancellation is read by meaning and shown as a quote", () => {
  it.each(["Der Elternabend muss leider ausfallen.", "Leider müssen wir den Elternabend am 12.01.2027 absagen.",
    "Der Elternabend wird nicht stattfinden.", "Le concert est annulé."])("accepts any wording that is printed: %s", text => {
    expect(checkReading(state("cancelled", text), lines(invitation, text), true)).toEqual({ kind: "inactive", state: "cancelled", quote: text });
  });
  it.each(["Die Gebühr entfällt für Geschwisterkinder.", "An diesem Tag entfällt der Sportunterricht.", "Die bisherige Regelung wird aufgehoben."])(
    "keeps the appointment and shows the passage when something else is dropped: %s", text => {
      expect(checkReading(evening, lines(invitation, text), true)).toMatchObject({ kind: "date", start: "19:30", caution: text });
    });
  it("does not add a caution to an ordinary letter or for a payment next to an appointment", () => {
    expect(checkReading(evening, lines(invitation, "Die erste Rate wurde bereits bezahlt."), true)).toMatchObject({ kind: "date", caution: undefined });
  });
  it("keeps the remaining amount open after an instalment", () => {
    const source = lines("Die erste Rate wurde bereits bezahlt.", "Der Restbetrag ist fällig am 15.01.2027.");
    expect(checkReading(valid(entry("2027-01-15", "fällig am 15.01.2027")), source, false)).toMatchObject({ kind: "date", day: "2027-01-15", start: null });
  });
  it("asks when the status has no printed proof, contradicts itself or sits in a withheld line", () => {
    const ask = { kind: "ask", missing: "status" };
    expect(checkReading(state("cancelled", "Der Elternabend entfällt."), lines(invitation), true)).toEqual(ask);
    expect(checkReading(state("cancelled", null), lines(invitation), true)).toEqual(ask);
    expect(checkReading(state("unclear", null), lines(invitation), true)).toEqual(ask);
    expect(checkReading(undefined, lines(invitation), true)).toEqual(ask);
    expect(checkReading(evening, [...lines(invitation), { text: "", page: 1, state: "cancelled" }], true)).toEqual(ask);
  });
});

describe("what the model sees", () => {
  beforeEach(() => create.mockReset());
  it("shows the dates and a late cancellation of a long scan, or nothing at all", () => {
    const filler = Array.from({ length: 12 }, (_, page) => Array.from({ length: 80 }, () => ({ text: "Anfahrt zum Gelände über den Waldweg.", page: page + 1 }))).flat();
    const pages = readerPages([{ text: invitation, page: 1 }, ...filler, { text: "Der Abend muss leider ausfallen.", page: 13 }]);
    expect(pages?.[0].text).toContain("19:30");
    expect(pages?.at(-1)).toMatchObject({ page: 13 });
    expect(pages?.at(-1)?.text).toContain("ausfallen");
    expect(JSON.stringify(pages).length).toBeLessThan(20_500);
    expect(readerPages(Array.from({ length: 900 }, () => ({ text: invitation, page: 1 })))).toBeUndefined();
  });
  it("masks links and credentials but keeps the passage around a link", () => {
    const source = passages([{ page_number: 1, ocr_markdown: "Elternabend am 12.01.2027 um 19:30 Uhr, Infos: https://example.org/x\nPasswort: geheim123" }], "", true);
    const shown = JSON.stringify(readerPages(source));
    expect(shown).toContain("19:30");
    expect(shown).not.toMatch(/example\.org|geheim123/u);
  });
  it("sends the letter as data without storage or tools and validates the result", async () => {
    create.mockResolvedValue({ status: "completed", output_text: JSON.stringify(evening) });
    expect(await readDocument("actor", lines(invitation), true)).toEqual(evening);
    const [request] = create.mock.calls[0];
    expect(request).toMatchObject({ store: false, text: { format: { name: "document_reading", strict: true } } });
    expect(request.tools).toBeUndefined();
    expect(request.instructions).not.toContain("Elternabend");
    expect(JSON.parse(request.input)).toEqual({ want: "appointment", pages: [{ page: 1, text: invitation }] });
    create.mockResolvedValue({ status: "incomplete", output_text: "" });
    await expect(readDocument("actor", lines(invitation), true)).rejects.toThrow();
    create.mockResolvedValue({ status: "completed", output_text: JSON.stringify({ ...evening, title: "x" }) });
    await expect(readDocument("actor", lines(invitation), true)).rejects.toThrow();
  });
});

it("shortens a long quote for display", () => {
  expect(documentQuote("a ".repeat(200)).length).toBeLessThanOrEqual(222);
});
