// @vitest-environment node
import { describe, expect, it } from "vitest";
import { contractAnswer } from "../contract-date";
import { passages } from "../document-answer";
import { documentCaption, needsStorageDecision } from "../document-followup";
import { documentExtract, documentPlan, documentRequest, extractRequest, wantsPlan } from "../document-plan";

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

describe("a possible cancellation comes before the remaining steps", () => {
  it.each(["Fällt aus.", "Abgesagt", "Le concert est annulé.", "The appointment was cancelled.",
    "Evento cancelado.", "Evento annullato.", "Entfällt", "Der Termin findet nicht statt."])(
    "points to a separate cancellation: %s", text => {
      const source = lines("Schulchor am 10.01.2027 um 18:30 Uhr.", text);
      expect(documentPlan(source)).not.toContain("Welche Aufgabe");
    });

  it.each(["Die Rechnung ist storniert.", "Bereits bezahlt.", "Bitte nicht mehr überweisen.",
    "Invoice already paid.", "Facture payée.", "Factura pagada.", "Pagamento già effettuato.", "Fatura paga."])(
    "does not offer a task next to a settled deadline: %s", text => {
      const source = lines("Bitte bis zum 18.02.2027 bezahlen.", text);
      expect(documentPlan(source)).not.toContain("Welche Aufgabe");
    });

  it("finds late deadlines and a later cancellation, but does not send a long scan to the model", () => {
    const pages = Array.from({ length: 11 }, (_, i) => ({ page_number: i+1, ocr_markdown: "Anfahrt zum Gelände.\n".repeat(12) }));
    pages[10].ocr_markdown += "Einwilligung bis zum 20.03.2027 abgeben.";
    const local = passages(pages, "Was muss ich tun?", true);
    expect(documentPlan(local)).toContain("20.03.2027");
    expect(passages(pages, "Einwilligung")).toHaveLength(100);
    expect(passages(pages, "Einwilligung")[0].page).toBe(11);
    pages[10].ocr_markdown += "\nStorno";
    expect(documentPlan(passages(pages, "Was muss ich tun?", true))).toContain("„Storno“");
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
  expect(documentPlan(local)).toContain("Absage");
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
    expect(documentPlan(bill)).toContain("18.02.2027");
  });

  it.each([
    "Eine Stornierung ist möglich. Der Termin wurde abgesagt.",
    "Sollte sich etwas ändern, melden wir uns. Die Veranstaltung fällt aus.",
    "Cancellation policy applies, but this appointment is cancelled.",
  ])("still honors an actual cancellation alongside a policy: %s", text => {
    const source = lines("Konzert am 01.05.2027.", text);
    expect(documentPlan(source)).toContain("Absage");
  });

  it("keeps a real payment acknowledgement alongside a conditional reminder", () => {
    const source = lines("Zahlbar bis 01.05.2027.", "Falls Sie schon bezahlt haben, ignorieren Sie das. Zahlung bereits erfolgt.");
    expect(documentPlan(source)).toContain("erledigt");
  });
});

it("does not mistake the month of May for a cancellation condition", () => {
  expect(documentPlan(lines("The event on May 5 is cancelled."))).toContain("Absage");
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
  expect(documentPlan(bill)).toContain(text);
});

it.each(["Die Rechnung ist vollständig beglichen.", "Der Betrag wurde bereits bezahlt.", "Paid on 17.02.2027.",
  "This invoice has been paid.", "La facture a été payée.", "La factura ya ha sido pagada."])(
  "points to affirmative settlement evidence: %s", text => {
    const bill = lines("Bitte bis 18.02.2027 bezahlen.", text);
    expect(documentPlan(bill)).toContain("erledigt");
  });
