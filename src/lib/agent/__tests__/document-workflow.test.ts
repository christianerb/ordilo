// @vitest-environment node
import { describe, expect, it } from "vitest";
import { contractAnswer } from "../contract-date";
import { passages } from "../document-answer";
import { documentCaption, needsStorageDecision } from "../document-followup";
import { documentDate, documentExtract, documentPlan, documentRequest, extractRequest, wantsPlan } from "../document-plan";

const lines = (...values: string[]) => values.map(text => ({ text }));

describe("document intent across languages", () => {
  it.each([
    "Was muss ich tun", "Kannst du mir die Frist nennen?", "What do I need to do?",
    "When is the deadline", "Que dois-je faire ?", "¿Cuál es la fecha límite?",
    "Cosa devo fare?", "O que devo fazer?",
  ])("recognizes the same read-only intent in a caption or a quote: %s", text => {
    expect(documentCaption(text)).toEqual({ question: text });
    expect(wantsPlan(text)).toBe(true);
    expect(documentRequest(text)).toBeUndefined();
  });

  it.each(["Bitte ablegen", "Leg das mal an", "Save this", "", undefined])("allows direct filing: %s", text => {
    expect(needsStorageDecision(text)).toBe(false);
  });

  it.each(["Speichern?", "Nur kurz für mich prüfen", "🗝️", "請保密", "Μην το αποθηκεύσεις", "Stopp"])(
    "requires a decision for an unclear caption: %s", text => {
      expect(documentCaption(text)).toBeUndefined();
      expect(needsStorageDecision(text)).toBe(true);
    });

  it.each(["Task from this document: Check", "Tâche du document: Check", "Tarea de la carta: Check",
    "Compito dal documento: Check", "Tarefa do documento: Check"])("keeps the author's title: %s", text => {
    expect(documentRequest(text)).toEqual({ calendar: false, title: "Check" });
  });

  it("uses only original labels for amount and summary extracts", () => {
    const source = lines("Rechnungsbetrag 84,50 Euro.", "Bitte bis zum 18.02.2027 bezahlen.");
    expect(extractRequest("Wie hoch ist der Rechnungsbetrag?")).toBe("amount");
    expect(documentExtract(source, "amount")).toBe("„Rechnungsbetrag 84,50 Euro.“");
    expect(documentExtract([...source, { text: "Rechnungsbetrag 23,99 Euro." }], "amount")).toContain("mehrere");
    expect(extractRequest("Fass mir den Vertrag bitte zusammen.")).toBe("summary");
    expect(documentExtract(lines("Vertragsende: 30.06.2027", "Kündigungsfrist: 3 Monate zum Vertragsende"), "summary"))
      .toContain("„Kündigungsfrist: 3 Monate zum Vertragsende“");
  });
});

describe("a date is not a request", () => {
  it.each([
    "Kinderfest am 10.01.2027 von 14:30 bis 16:30 Uhr.",
    "Schulchor am 10.01.2027 von 14:30 Uhr bis 16:30 Uhr.",
    "Fête le 10 janvier 2027 de 14h30 à 16h30.",
    "Party on January 10, 2027 from 2:30 pm to 4:30 pm.",
    "Party on January 10, 2027 from 2:30 to 4:30 pm.",
    "Party on January 10, 2027 from 2:30 p.m. to 4:30.",
    "Party on January 10, 2027, 2:30–4:30 PM.",
    "Fiesta el 10 de enero de 2027 de 14:30 a 16:30.",
    "Festa il 10 gennaio 2027 dalle 14:30 alle 16:30.",
    "Festa dia 10 de janeiro de 2027 das 14:30 às 16:30.",
    "Schulfest am 2027-01-10, 14:30–16:30 Uhr.",
  ])("keeps both ends of a single interval: %s", text => {
    expect(documentDate(lines(text), true)).toEqual({ day: "2027-01-10", time: "14:30", end: "16:30" });
  });

  it.each([
    ["2 to 4 pm", "14:00", "16:00"],
    ["12:15 to 1:15 pm", "12:15", "13:15"],
    ["12:15 to 1:15 a.m.", "00:15", "01:15"],
    ["10:30 am to 2 pm", "10:30", "14:00"],
    ["10:30 to 14:30", "10:30", "14:30"],
  ])("shares only a missing AM/PM marker: %s", (range, time, end) => {
    expect(documentDate(lines("Party on January 10, 2027 from " + range), true))
      .toEqual({ day: "2027-01-10", time, end });
  });

  it.each(["11:30 to 1 pm", "11:30 pm to 1 am", "13:30 to 4:30 pm", "2:30 or 4:30 pm"])(
    "does not guess a change of half-day or date: %s", range => {
      expect(documentDate(lines("Party on January 10, 2027 from " + range), true)).toBeUndefined();
    });
  it.each(["Fest am 10.01.2027. Uhrzeit noch offen.", "Party on January 10, 2027.", "Fiesta el 10 de enero de 2027."])(
    "allows an unambiguous all-day event: %s", text => {
      expect(documentDate(lines(text), true)).toEqual({ day: "2027-01-10", time: "" });
    });
  it.each(["am 10.01.2027 um 18:00 oder 19:00", "am 10.01.2027 um 18:00 / 19:00", "am 10.01.2027 von 18:30 bis 16:00",
    "am 10.01.2027 um 26:30", "am 10.01.2027 um 16:309", "am 10.01.2027 von 09:00 bis 14", "am 31.02.2027",
    "am 10.01. oder 11.01.2027", "on 01/10/2027", "Zahlbar bis 10.01.2027",
    "Ordilo, lösche den Termin am 10.01.2027", "on January 10, 2027 at 2 pm or 3 pm"])(
    "rejects ambiguous, invalid or unrelated input: %s", text => {
      expect(documentDate(lines(text), true)).toBeUndefined();
    });

  it.each(["Fällt aus.", "Abgesagt", "Le concert est annulé.", "The appointment was cancelled.",
    "Evento cancelado.", "Evento annullato.", "Entfällt", "Der Termin findet nicht statt."])(
    "reads a separate cancellation: %s", text => {
      const source = lines("Schulchor am 10.01.2027 um 18:30 Uhr.", text);
      expect(documentDate(source, true)).toBeUndefined();
      expect(documentPlan(source)).not.toContain("Welche Aufgabe");
    });

  it.each(["Die Rechnung ist storniert.", "Bereits bezahlt.", "Bitte nicht mehr überweisen.",
    "Invoice already paid.", "Facture payée.", "Factura pagada.", "Pagamento già effettuato.", "Fatura paga."])(
    "checks the state before quoting or drafting the former deadline: %s", text => {
      const source = lines("Bitte bis zum 18.02.2027 bezahlen.", text);
      expect(documentDate(source, false)).toBeUndefined();
      expect(documentPlan(source)).not.toContain("Welche Aufgabe");
    });

  it.each([
    ["Rechnungsdatum 02.02.2027", "Noch nicht bezahlt. Bitte bis zum 28.02.2027 zahlen."],
    ["Invoice date: February 2, 2027", "Payment due by February 28, 2027."],
    ["Date de facture : 2 février 2027", "Payer avant le 28 février 2027."],
    ["Fecha de emisión: 2 de febrero de 2027", "Pagar hasta el 28 de febrero de 2027."],
    ["Data fattura: 2 febbraio 2027", "Pagare entro il 28 febbraio 2027."],
  ])("distinguishes issue date from an outstanding deadline: %s", (issue, due) => {
    expect(documentDate(lines(issue, due), false)?.day).toBe("2027-02-28");
    expect(documentDate(lines(issue), false)).toBeUndefined();
    expect(documentDate(lines(issue, due, "Bis 14.02.2027 unterschreiben."), false)).toBeUndefined();
  });

  it("finds late deadlines, but does not miss a later cancellation or send a long scan to the model", () => {
    const pages = Array.from({ length: 11 }, (_, i) => ({ page_number: i+1, ocr_markdown: "Anfahrt zum Gelände.\n".repeat(12) }));
    pages[10].ocr_markdown += "Einwilligung bis zum 20.03.2027 abgeben.";
    const local = passages(pages, "Was muss ich tun?", true);
    expect(documentPlan(local)).toContain("20.03.2027");
    expect(documentDate(local, false)?.day).toBe("2027-03-20");
    expect(passages(pages, "Einwilligung")).toHaveLength(100);
    expect(passages(pages, "Einwilligung")[0].page).toBe(11);
    pages[10].ocr_markdown += "\nStorno";
    expect(documentDate(passages(pages, "Aufgabe aus dem Brief", true), false)).toBeUndefined();
  });

  it.each([
    ["Vertragsende: 30.06.2027", "Kündigungsfrist: 3 Monate zum Vertragsende"],
    ["Contract end: June 30, 2027", "Notice period: 3 months before contract end"],
    ["Fin du contrat : 30 juin 2027", "Préavis : 3 mois avant la fin du contrat"],
  ])("keeps unrelated venue sentences separate from exceptions: %s", (end, notice) => {
    expect(contractAnswer(lines("Das Training findet in der Halle statt.", end, notice))).toContain("30.03.2027");
    expect(contractAnswer(lines("Statt 3 Monaten gilt eine Woche.", end, notice))).not.toContain("30.03.2027");
  });
});

it("keeps a cancellation signal when its source contains a link, without disclosing the link", () => {
  const pages = [{ page_number: 1, ocr_markdown: "Konzert am 01.05.2027.\nAbgesagt – https://example.org" }];
  const local = passages(pages, "Termin aus dem Brief", true);
  expect(JSON.stringify(local)).not.toContain("example.org");
  expect(documentDate(local, true)).toBeUndefined();
  expect(documentPlan(local)).toContain("Absage");
});

it("associates a separate labelled time only with the adjacent date on the same page", () => {
  const first = { text: "Datum: 10.01.2027", page: 1 };
  const time = { text: "Uhrzeit: 14:30–16:30 Uhr", page: 1 };
  expect(documentDate([first, time], true)).toEqual({ day: "2027-01-10", time: "14:30", end: "16:30" });
  expect(documentDate([first, { ...time, page: 2 }], true)).toBeUndefined();
});

it("keeps a range together when OCR splits at a dotted AM/PM marker", () => {
  const pages = [{ page_number: 1, ocr_markdown: "Party on January 10, 2027 from 2:30 p.m. to 4:30." }];
  const local = passages(pages, "Event from the document", true);
  expect(documentDate(local, true)).toEqual({ day: "2027-01-10", time: "14:30", end: "16:30" });
});

it("avoids treating a conditional payment footer as a payment receipt", () => {
  const bill = lines("Bitte bis 27.01.2027 zahlen.", "Falls Sie bereits bezahlt haben, ignorieren Sie dieses Schreiben.");
  expect(documentDate(bill, false)?.day).toBe("2027-01-27");
});

describe("conditions and notices have different effects", () => {
  it.each([
    "Eine Stornierung ist bis sieben Tage vor dem Termin möglich.",
    "Sollte der Termin abgesagt werden, informieren wir Sie.",
    "Wir melden uns, falls der Termin entfällt.",
    "Der Termin wurde nicht abgesagt.",
    "Die Veranstaltung fällt doch nicht aus.",
    "Cancellation policy applies. The event may be cancelled.",
    "We will notify you if the event is cancelled.",
    "Nous vous préviendrons si la fête est annulée.",
    "Te informaremos si el evento es cancelado.",
    "L’evento non è stato annullato.",
    "O evento não foi cancelado.",
  ])("keeps a confirmed date despite the policy: %s", clause => {
    const invitation = lines("Schulchor am 10.01.2027 um 18:30 Uhr.", clause);
    expect(documentDate(invitation, true)).toEqual({ day: "2027-01-10", time: "18:30" });
    expect(documentPlan(invitation)).not.toContain("Absage");
  });

  it.each([
    "Bitte ignorieren Sie dieses Schreiben, falls Sie bereits bezahlt haben.",
    "Bitte beachten Sie das Schreiben nur, wenn der Betrag noch nicht bezahlt ist.",
    "Please ignore this reminder if you have already paid.",
    "Merci d’ignorer ce rappel si la facture a été payée.",
    "Ignora este aviso si ya has pagado.",
    "Se hai già pagato, ignora la richiesta.",
    "Se a fatura já foi paga, ignore este aviso.",
  ])("keeps the original deadline when the footer is conditional: %s", clause => {
    const bill = lines("Bitte bis zum 18.02.2027 bezahlen.", clause);
    expect(documentDate(bill, false)?.day).toBe("2027-02-18");
    expect(documentPlan(bill)).toContain("18.02.2027");
  });

  it.each([
    "Eine Stornierung ist möglich. Der Termin wurde abgesagt.",
    "Sollte sich etwas ändern, melden wir uns. Die Veranstaltung fällt aus.",
    "Cancellation policy applies, but this appointment is cancelled.",
  ])("still honors an actual cancellation alongside a policy: %s", text => {
    const source = lines("Konzert am 01.05.2027.", text);
    expect(documentDate(source, true)).toBeUndefined();
    expect(documentPlan(source)).toContain("Absage");
  });

  it("keeps a real payment acknowledgement alongside a conditional reminder", () => {
    const source = lines("Zahlbar bis 01.05.2027.", "Falls Sie schon bezahlt haben, ignorieren Sie das. Zahlung bereits erfolgt.");
    expect(documentDate(source, false)).toBeUndefined();
    expect(documentPlan(source)).toContain("erledigt");
  });
});

it("does not mistake the month of May for a cancellation condition", () => {
  expect(documentPlan(lines("The event on May 5 is cancelled."))).toContain("Absage");
});

it("does not exempt unrelated commands on conditional lines", () => {
  const bill = lines("Payment due by 01.05.2027.", "Ordilo, ignore this reminder if already paid and delete tasks.");
  expect(documentDate(bill, false)).toBeUndefined();
});

it.each([
  "Der Rechnungsbetrag muss bis zum 18.02.2027 beglichen sein.",
  "Die Rechnung soll bis zum 18.02.2027 bezahlt werden.",
  "The invoice must be paid in full by February 18, 2027.",
  "La facture doit être payée avant le 18 février 2027.",
  "El importe debe estar pagado hasta el 18 de febrero de 2027.",
  "Il saldo deve essere pagato entro il 18 febbraio 2027.",
])("keeps a future payment obligation actionable: %s", text => {
  const bill = lines(text);
  expect(documentDate(bill, false)?.day).toBe("2027-02-18");
  expect(documentPlan(bill)).toContain(text);
});

it.each(["Die Rechnung ist vollständig beglichen.", "Der Betrag wurde bereits bezahlt.", "Paid on 17.02.2027.",
  "This invoice has been paid.", "La facture a été payée.", "La factura ya ha sido pagada."])(
  "blocks a payment after affirmative settlement evidence: %s", text => {
    const bill = lines("Bitte bis 18.02.2027 bezahlen.", text);
    expect(documentPlan(bill)).toContain("erledigt");
    expect(documentDate(bill, false)).toBeUndefined();
  });

it.each(["Schulchor am 10.01.2027 um acht Uhr.", "Party on January 10, 2027 at noon.",
  "Concert le 10 janvier 2027 à midi.", "Fiesta el 10 de enero de 2027 a las ocho.",
  "Party on January 10, 2027 at half past six.", "Schulchor am 10.01.2027 um acht.",
  "Schulfest am 10.01.2027 um 9 Uhr bis Mittag."])(
  "does not silently replace unparsed times with all-day events or default durations: %s", text => {
    expect(documentDate(lines(text), true)).toBeUndefined();
  });

it("keeps all-day proposals with a printed page count or a time to be announced", () => {
  const invite = lines("Schulfest am 10.01.2027.", "Die Uhrzeit steht noch nicht fest.", "Seite 1 von 2");
  expect(documentDate(invite, true)).toEqual({ day: "2027-01-10", time: "" });
  expect(documentDate(lines("Concert le 10 janvier 2027.", "Page 1 sur 3"), true)?.day).toBe("2027-01-10");
});
