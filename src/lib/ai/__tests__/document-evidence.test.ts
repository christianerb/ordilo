import { describe, expect, it, vi } from "vitest";
import { pastDateStatedAsFuture, readableQuote, readDocumentEvidence, selectEvidenceWindow, verifyDocumentAnswer, type DocumentEvidence } from "../document-evidence";

const id = "10000000-0000-4000-8000-000000000001";
const quote = "Hannahs Deutschlandticket: gültig bis 31.08.2027. Kündigungsfrist: 10.08.2027.";
const pages: DocumentEvidence[] = [{ documentId: id, title: "Abo-Bestätigung Hannah", page: 2, text: quote }];
const answer = { claims: [{ text: "Hannahs Ticket gilt bis zum 31. August 2027.", document_id: id, page_number: 2, quote, highlight: "31.08.2027" }], state: "answered" };

describe("document answer evidence", () => {
  it("accepts a correct paraphrase without repeating a document title", () => {
    const result = verifyDocumentAnswer(answer, pages, ["Hannah", "Emma"]);
    expect(result).toMatchObject({ text: answer.claims[0].text, sources: [{ page_number: 2, quote, cited: true }], state: "answered" });
  });
  it.each([
    ["invented year", { text: "Laut Abo-Bestätigung Hannah gilt das Ticket bis 31.08.2099." }],
    ["wrong person", { text: "Emmas Ticket gilt bis 31.08.2027." }],
    ["invented quotation", { quote: "Hannahs Ticket ist kostenlos gültig bis 31.08.2027." }],
    ["cancellation date used as validity", { text: "Hannahs Ticket gilt bis 10.08.2027.", highlight: "10.08.2027" }],
    ["foreign document", { document_id: "10000000-0000-4000-8000-000000000002" }],
    ["invented highlight", { highlight: "Kostenlos" }],
  ])("rejects %s", (_name, changes) => {
    expect(verifyDocumentAnswer({ ...answer, claims: [{ ...answer.claims[0], ...changes }] }, pages, ["Hannah", "Emma"])).toHaveProperty("error");
  });
  it("corrects a miscounted page to the read page that carries the quote", () => {
    const result = verifyDocumentAnswer({ ...answer, claims: [{ ...answer.claims[0], page_number: 3 }] }, pages, ["Hannah", "Emma"]);
    expect(result).toMatchObject({ sources: [{ page_number: 2, quote, cited: true }], state: "answered" });
  });
  it("rejects a page of another document even when its page number matches", () => {
    const other: DocumentEvidence = { documentId: "10000000-0000-4000-8000-000000000002", title: "Andere Unterlage", page: 2, text: quote };
    const result = verifyDocumentAnswer({ ...answer, claims: [{ ...answer.claims[0], document_id: other.documentId }] }, [pages[0]], ["Hannah", "Emma"]);
    expect(result).toHaveProperty("error");
  });
  it("keeps the verified claims when another claim fails, and reports it for correction", () => {
    const result = verifyDocumentAnswer(
      { ...answer, claims: [answer.claims[0], { ...answer.claims[0], text: "Die Kosten betragen 99 Euro." }] },
      pages,
    );
    // One unverifiable claim must not discard the verified one: the answer
    // keeps its proven half and the model gets the failing claim back for
    // correction instead of losing everything.
    expect(result).not.toHaveProperty("error");
    expect(result).toMatchObject({
      text: answer.claims[0].text,
      state: "partial",
      unverified_claims: [expect.stringContaining("steht nicht in ihrem Beleg")],
    });
  });
  it("keeps a verified conflict even when a third claim fails", () => {
    const second = { ...pages[0], page: 3, text: "Hannahs Deutschlandticket: gültig bis 30.09.2027." };
    const result = verifyDocumentAnswer({ ...answer, state: "conflict", claims: [answer.claims[0], {
      text: "Die Verlängerung nennt den 30.09.2027.", document_id: id, page_number: 3, quote: second.text,
    }, { ...answer.claims[0], text: "Die Kosten betragen 99 Euro." }] }, [...pages, second]);
    expect(result).toMatchObject({ state: "conflict", unverified_claims: [expect.any(String)] });
  });
  it("keeps distinct sources for conflicting records", () => {
    const second = { ...pages[0], page: 3, text: "Hannahs Deutschlandticket: gültig bis 30.09.2027." };
    const result = verifyDocumentAnswer({ ...answer, state: "conflict", claims: [answer.claims[0], {
      text: "Die Verlängerung nennt den 30.09.2027.", document_id: id, page_number: 3, quote: second.text,
    }], gap: "Die Unterlagen nennen unterschiedliche Enddaten." }, [...pages, second]);
    expect(result).toMatchObject({ state: "conflict", sources: [{ page_number: 2 }, { page_number: 3 }] });
  });
  it("shows an OCR Markdown quote as the plain letter text", () => {
    const ocr = "## Kündigung\nSie möchten nicht verlängern? Dann kündigen Sie bis spätestens **30. November 2026** – online unter [funkwelle.example/kuendigen](http://funkwelle.example/kuendigen) oder per Brief.";
    const letter = [{ documentId: id, title: "Handyvertrag", page: 1, text: ocr }];
    const result = verifyDocumentAnswer({ claims: [{ text: "Du kannst bis zum 30. November 2026 kündigen.", document_id: id, page_number: 1,
      quote: ocr, highlight: "30. November 2026" }], state: "answered" }, letter);
    const shown = "Kündigung\nSie möchten nicht verlängern? Dann kündigen Sie bis spätestens 30. November 2026 – online unter funkwelle.example/kuendigen oder per Brief.";
    expect(result).toMatchObject({ sources: [{ quote: shown, excerpt: shown, highlight: "30. November 2026" }] });
  });
  it("accepts a quote copied from the readable letter instead of the OCR Markdown", () => {
    const ocr = "Sie möchten nicht verlängern? Dann kündigen Sie bis spätestens **30. November 2026** – online unter [funkwelle.example/kuendigen](http://funkwelle.example/kuendigen) oder per Brief.";
    const letter = [{ documentId: id, title: "Handyvertrag", page: 1, text: ocr }];
    for (const quote of [
      "Dann kündigen Sie bis spätestens 30. November 2026 – online unter funkwelle.example/kuendigen oder per Brief.",
      "Dann kündigen Sie bis spätestens 30. November 2026 - online unter funkwelle.example/kuendigen",
    ]) {
      const result = verifyDocumentAnswer({ claims: [{ text: "Du kannst bis zum 30. November 2026 kündigen.", document_id: id, page_number: 1,
        quote, highlight: "30. November 2026" }], state: "answered" }, letter);
      expect(result).not.toHaveProperty("error");
    }
    const invented = verifyDocumentAnswer({ claims: [{ text: "Du kannst bis zum 30. November 2026 kündigen.", document_id: id, page_number: 1,
      quote: "Dann kündigen Sie bis spätestens 30. November 2026 telefonisch.", highlight: "30. November 2026" }], state: "answered" }, letter);
    expect(invented).toHaveProperty("error");
  });
  it("accepts a highlight that spans OCR Markdown formatting", () => {
    const ocr = "Monatlicher Grundbeitrag **49** €";
    const result = verifyDocumentAnswer({
      state: "answered",
      claims: [{
        text: "Der monatliche Grundbeitrag beträgt 49 €.",
        document_id: id,
        page_number: 1,
        quote: ocr,
        highlight: "49 €",
      }],
    }, [{ documentId: id, title: "Mitgliedschaft", page: 1, text: ocr }]);
    expect(result).toMatchObject({
      state: "answered",
      sources: [{ highlight: "49 €", cited: true }],
    });
  });
  it("rejects a quote that is only markup", () => {
    const letter = [{ documentId: id, title: "Handyvertrag", page: 1, text: "Sie können jederzeit kündigen." }];
    for (const quote of ["<br><br><br>", "**  **  ** __"]) {
      const result = verifyDocumentAnswer({ claims: [{ text: "Du kannst jederzeit kündigen.", document_id: id, page_number: 1, quote }], state: "answered" }, letter);
      expect(result).toHaveProperty("error");
    }
  });
  it("leaves plain text, IBANs and lone asterisks untouched", () => {
    const plain = "IBAN DE12 5005 0000 0123 4567 89, Preis 3 * 12 Euro, Verwendungszweck Klasse_3b.";
    expect(readableQuote(plain)).toBe(plain);
    expect(readableQuote("Termin am *Montag* um __9 Uhr__<br>bitte pünktlich")).toBe("Termin am Montag um 9 Uhr bitte pünktlich");
    expect(readableQuote("Aktenzeichen ABC__123__DEF und file__name__v2")).toBe("Aktenzeichen ABC__123__DEF und file__name__v2");
    expect(readableQuote("Kartennummer **** **** **** 1234, Formel 2**3**4")).toBe("Kartennummer **** **** **** 1234, Formel 2**3**4");
    expect(readableQuote("_Wichtig_: Klasse_3b und user_name_2 bleiben")).toBe("Wichtig: Klasse_3b und user_name_2 bleiben");
  });
  it("keeps a link destination the label does not already show", () => {
    expect(readableQuote("Zusagen [hier](https://schule.example/r/K7f3) bis Freitag")).toBe("Zusagen hier (https://schule.example/r/K7f3) bis Freitag");
    expect(readableQuote("Siehe [Info](https://example.de/wiki/Foo_(Bar)).")).toBe("Siehe Info (https://example.de/wiki/Foo_(Bar)).");
    expect(readableQuote("Portal: [Info](https://example.de \"Portal\")")).toBe("Portal: Info (https://example.de)");
    expect(readableQuote("unter [www.example.de/a](https://www.example.de/a/) und ![Logo](logo.png)")).toBe("unter www.example.de/a und Logo (logo.png)");
    expect(readableQuote("Liste [1] und [x](")).toBe("Liste [1] und [x](");
  });
  it("finds a relevant later paragraph beyond the old 500-character cutoff", () => {
    const text = "Allgemeine Bedingungen. ".repeat(600) + "\n\n" + quote;
    expect(selectEvidenceWindow(text, "Hannah Deutschlandticket gültig", 1_500)).toContain(quote);
  });
});

describe("form documents", () => {
  const pageText = [
    "Mitglieds-ID: 1-3082",
    "Vorname **EMMA** Nachname **MUSTER**",
    "## Mitgliedschaft",
    "Monatlicher Grundbeitrag **01.10.26** **49** €",
    "ggf. abzgl. 10 % Studenten/Familien-Rabatt **-** **4,90** €",
    "Vorabnutzung ab dem **23.09** anteilig **=** **44,10** €",
    "**Folgeabbuchungen** **=** **92,17** €",
    "Familien-mitglied",
    "**HANNAH MUSTER**",
  ].join("\n\n");
  const form: DocumentEvidence[] = [{ documentId: id, title: "ACADEMY Anmeldung Emma", page: 1, text: pageText }];

  it.each(["...", "…", "[…]", "\n\n"])("accepts a form quote that joins distant fields with %j", (join) => {
    const quote = ["Vorname **EMMA** Nachname **MUSTER**", "Monatlicher Grundbeitrag **01.10.26** **49** €"].join(join);
    const result = verifyDocumentAnswer({
      state: "answered",
      claims: [{
        text: "Für Emma ist ein monatlicher Grundbeitrag von 49 € angegeben.",
        document_id: id, page_number: 1, quote, highlight: "49 €",
      }],
    }, form, ["Emma", "Hanna"]);
    expect(result).toMatchObject({ state: "answered", sources: [{ cited: true, page_number: 1 }] });
  });

  it("keeps the skip between joined fields visible in the displayed quote", () => {
    const result = verifyDocumentAnswer({
      state: "answered",
      claims: [{
        text: "Für Emma ist ein monatlicher Grundbeitrag von 49 € angegeben.",
        document_id: id, page_number: 1,
        quote: "Vorname **EMMA** Nachname **MUSTER**\n\nMonatlicher Grundbeitrag **01.10.26** **49** €",
      }],
    }, form);
    expect(result).toMatchObject({
      sources: [{ quote: "Vorname EMMA Nachname MUSTER … Monatlicher Grundbeitrag 01.10.26 49 €" }],
    });
  });

  it("rejects joined passages quoted against the page order", () => {
    const result = verifyDocumentAnswer({
      state: "answered",
      claims: [{
        text: "Für Emma ist ein monatlicher Grundbeitrag von 49 € angegeben.",
        document_id: id, page_number: 1,
        quote: "Monatlicher Grundbeitrag **01.10.26** **49** € ... Vorname **EMMA** Nachname **MUSTER**",
        highlight: "49 €",
      }],
    }, form);
    expect(result).toHaveProperty("error");
  });

  it("accepts a form chain of six fields and rejects a seventh passage", () => {
    const claim = (quote: string) => verifyDocumentAnswer({
      state: "answered",
      claims: [{ text: "Für Emma ist ein monatlicher Grundbeitrag von 49 € angegeben.", document_id: id, page_number: 1, quote }],
    }, form);
    expect(claim("Vorname **EMMA** Nachname **MUSTER** ... Grundbeitrag laut Tabelle 49 €")).toHaveProperty("error");
    expect(claim(["Mitglieds-ID: 1-3082", "Vorname **EMMA** Nachname **MUSTER**", "## Mitgliedschaft",
      "Monatlicher Grundbeitrag **01.10.26** **49** €", "Familien-mitglied", "**HANNAH MUSTER**"].join(" ... ")))
      .toMatchObject({ state: "answered" });
    expect(claim(["Mitglieds-ID: 1-3082", "Vorname **EMMA** Nachname **MUSTER**", "## Mitgliedschaft",
      "Monatlicher Grundbeitrag **01.10.26**", "**49** €", "Familien-mitglied", "**HANNAH MUSTER**"].join(" ... ")))
      .toHaveProperty("error");
  });

  it("rejects an amount assigned to the wrong form field", () => {
    const wrong = verifyDocumentAnswer({
      state: "answered",
      claims: [{
        text: "Für Emma nennt die Anmeldung 44,10 € für die Folgeabbuchungen.",
        document_id: id, page_number: 1,
        quote: "Vorname **EMMA** Nachname **MUSTER** ... Vorabnutzung ab dem **23.09** anteilig **=** **44,10** € ... **Folgeabbuchungen** **=** **92,17** €",
        highlight: "44,10 €",
      }],
    }, form, ["Emma", "Hannah"]);
    expect(wrong).toHaveProperty("error");
    const right = verifyDocumentAnswer({
      state: "answered",
      claims: [{
        text: "Die Folgeabbuchungen betragen 92,17 €.",
        document_id: id, page_number: 1,
        quote: "**Folgeabbuchungen** **=** **92,17** €",
        highlight: "92,17 €",
      }],
    }, form, ["Emma", "Hannah"]);
    expect(right).toMatchObject({ state: "answered" });
  });

  it("decides on the page when a joined quote leaves the field's own amount out", () => {
    const quote = "Vorabnutzung ab dem ... **92,17** €";
    const wrong = verifyDocumentAnswer({
      state: "answered",
      claims: [{
        text: "Die Vorabnutzung beträgt 92,17 €.",
        document_id: id, page_number: 1, quote, highlight: "92,17 €",
      }],
    }, form, ["Emma", "Hannah"]);
    expect(wrong).toHaveProperty("error");
    const right = verifyDocumentAnswer({
      state: "answered",
      claims: [{
        text: "Die Vorabnutzung beträgt 44,10 €.",
        document_id: id, page_number: 1,
        quote: "Vorabnutzung ab dem ... **44,10** €",
        highlight: "44,10 €",
      }],
    }, form, ["Emma", "Hannah"]);
    expect(right).toMatchObject({ state: "answered" });
  });

  it("keeps each field with its own amount when a sentence lists several", () => {
    const result = verifyDocumentAnswer({
      state: "answered",
      claims: [{
        text: "Für Emma ist ein monatlicher Grundbeitrag von 49 € und ein Familienrabatt von 4,90 € aufgeführt.",
        document_id: id, page_number: 1,
        quote: "Monatlicher Grundbeitrag **01.10.26** **49** € ... ggf. abzgl. 10 % Studenten/Familien-Rabatt **-** **4,90** €",
        highlight: "49 €",
      }],
    }, form, ["Emma", "Hannah"]);
    expect(result).toMatchObject({ state: "answered" });
  });

  it("binds a field to the amount that follows it on a crowded row", () => {
    const crowded: DocumentEvidence[] = [{
      documentId: id, title: "ACADEMY Anmeldung Emma", page: 1,
      text: "Monatlicher Grundbeitrag 01.10.26 49 € Folgeabbuchungen = 92,17 €",
    }];
    const claim = (text: string) => verifyDocumentAnswer({
      state: "answered",
      claims: [{
        text, document_id: id, page_number: 1,
        quote: "Monatlicher Grundbeitrag 01.10.26 49 € Folgeabbuchungen = 92,17 €",
        highlight: text.includes("92,17") ? "92,17 €" : "49 €",
      }],
    }, crowded);
    expect(claim("Die Folgeabbuchungen betragen 49 €.")).toHaveProperty("error");
    expect(claim("Die Folgeabbuchungen betragen 92,17 €.")).toMatchObject({ state: "answered" });
  });

  it("keeps a joined quote from swapping the labels of two dates", () => {
    const letter: DocumentEvidence[] = [{
      documentId: id, title: "Vertrag", page: 1,
      text: "Kündigungsfrist 31.07.2027\n\nGültigkeitsende 31.08.2027",
    }];
    const claim = (text: string, quote: string) => verifyDocumentAnswer({
      state: "answered",
      claims: [{ text, document_id: id, page_number: 1, quote }],
    }, letter);
    expect(claim("Die Kündigungsfrist endet am 31.08.2027.", "Kündigungsfrist ... Gültigkeitsende 31.08.2027")).toHaveProperty("error");
    expect(claim("Die Kündigungsfrist endet am 31.07.2027.", "Kündigungsfrist 31.07.2027 ... Gültigkeitsende 31.08.2027")).toMatchObject({ state: "answered" });
    expect(claim("Die Kündigungsfrist endet am 31.07.2027.", "Kündigungsfrist 31.07.2027")).toMatchObject({ state: "answered" });
  });

  it("does not hand a label the date of the sentence before it", () => {
    const strom: DocumentEvidence[] = [{
      documentId: id, title: "Kündigungsbestätigung Strom", page: 1,
      text: "Stromvertrag der Familie. Vertragsende: 31.12.2027. Kündigung eingegangen am 05.08.2027.",
    }];
    const quote = "Vertragsende: 31.12.2027 ... Kündigung eingegangen am 05.08.2027.";
    const attempt = (text: string) => verifyDocumentAnswer({
      state: "answered",
      claims: [{ text, document_id: id, page_number: 1, quote, highlight: "31.12.2027" }],
    }, strom);
    // Both dates stand on the page beside their own label. A claim that keeps
    // them that way is right even where the other label happens to sit closer
    // to a date than its own does.
    expect(attempt("Entscheidend ist das Vertragsende: Der Vertrag endet am 31.12.2027, nicht der Eingang der Kündigung."))
      .toMatchObject({ state: "answered" });
    expect(attempt("Der Stromvertrag endet am 31.12.2027. Die Kündigung ging am 05.08.2027 ein, entscheidend ist aber das Vertragsende."))
      .toMatchObject({ state: "answered" });
    expect(attempt("Die Kündigung ging am 31.12.2027 ein.")).toHaveProperty("error");
  });

  it("reads a date with and without leading zeros as the same day", () => {
    const letter: DocumentEvidence[] = [{
      documentId: id, title: "Vertrag", page: 1,
      text: "Kündigungsfrist 01.07.27\n\nGültigkeitsende 1.7.27",
    }];
    const result = verifyDocumentAnswer({
      state: "answered",
      claims: [{ text: "Die Kündigungsfrist endet am 1.7.27.", document_id: id, page_number: 1,
        quote: "Kündigungsfrist ... Gültigkeitsende 1.7.27" }],
    }, letter);
    expect(result).toMatchObject({ state: "answered" });
  });

  it("rejects a quote joined across a source without page numbers", () => {
    const legacy: DocumentEvidence[] = [{
      documentId: id, title: "Alter Brief", page: null,
      text: "Marie zahlt 20 € Taschengeld.\n\nLaura zahlt 15 € Taschengeld.",
    }];
    const claim = (quote: string) => verifyDocumentAnswer({
      state: "answered",
      claims: [{ text: "Marie zahlt 20 € Taschengeld.", document_id: id, page_number: null, quote }],
    }, legacy);
    expect(claim("Marie zahlt 20 € Taschengeld.")).toMatchObject({ state: "answered" });
    expect(claim("Marie zahlt 20 € Taschengeld.\n\nLaura zahlt 15 € Taschengeld.")).toHaveProperty("error");
  });

  it("shows an identical claim once while keeping both page citations", () => {
    const second = { ...form[0]!, page: 2, text: pageText.replace("EMMA", "HANNAH") };
    const sentence = "Der Grundbeitrag beträgt 49 €.";
    const result = verifyDocumentAnswer({
      state: "answered",
      claims: [
        { text: sentence, document_id: id, page_number: 1, quote: "Monatlicher Grundbeitrag **01.10.26** **49** €" },
        { text: sentence, document_id: id, page_number: 2, quote: "Monatlicher Grundbeitrag **01.10.26** **49** €" },
      ],
    }, [...form, second], ["Emma", "Hannah"]);
    expect(result).not.toHaveProperty("error");
    if (!("error" in result)) {
      expect(result.text).toBe(sentence);
      expect(result.sources).toHaveLength(2);
      expect(result.sources.map((source) => source.page_number)).toEqual([1, 2]);
    }
  });
});

function database(doc: unknown, pages: unknown[] = []) {
  const filters: Array<[string, unknown]> = [];
  const from = vi.fn((table: string) => {
    const result = table === "documents" ? doc : pages;
    const chain = {
      select: vi.fn(() => chain), eq: vi.fn((key: string, value: unknown) => { filters.push([key, value]); return chain; }),
      order: vi.fn(() => chain), limit: vi.fn(() => chain),
      maybeSingle: vi.fn(async () => ({ data: result, error: null })),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: result, error: null }).then(resolve),
    };
    return chain;
  });
  return { client: { from } as unknown as Parameters<typeof readDocumentEvidence>[0], from, filters };
}

describe("reading original pages", () => {
  it("scopes a confirmed document to the active family before reading pages", async () => {
    const db = database({ id, title: "Ticket", document_type: "contract" }, [{ page_number: 2, ocr_markdown: quote }]);
    expect(await readDocumentEvidence(db.client, "family-a", id, "Ticket" )).toMatchObject([{ page: 2, text: quote }]);
    expect(db.filters).toEqual(expect.arrayContaining([["family_id", "family-a"], ["status", "confirmed"], ["document_id", id]]));
  });
  it.each([null, { id, document_type: "credentials", ocr_text: "secret" }])("does not read inaccessible or credential pages", async (doc) => {
    const db = database(doc);
    expect(await readDocumentEvidence(db.client, "family-a", id, "Ticket")).toEqual([]);
    expect(db.from).toHaveBeenCalledTimes(1);
  });
  it("does not invent a page number for legacy combined OCR", async () => {
    const db = database({ id, title: "Ticket", document_type: "contract", ocr_text: quote });
    expect(await readDocumentEvidence(db.client, "family-a", id, "Ticket")).toMatchObject([{ page: null }]);
    expect(await readDocumentEvidence(db.client, "family-a", id, "Ticket", 9)).toEqual([]);
  });
});

describe("hand-written notes", () => {
  const note = { id, title: "Code Stromzähler", document_type: "note", source: "manual" };

  it("lets a note whose text is only the value be answered through its title", async () => {
    const db = database(note, [{ page_number: 1, ocr_markdown: "8341" }]);
    const evidence = await readDocumentEvidence(db.client, "family-a", id, "wie ist der code vom stromzähler");
    expect(evidence).toMatchObject([{ page: 1, text: "Code Stromzähler\n8341", hasOriginal: false }]);
    expect(verifyDocumentAnswer({ state: "answered", claims: [{ text: "Der Code vom Stromzähler ist 8341.",
      document_id: id, page_number: 1, quote: "Code Stromzähler 8341", highlight: "8341" }] }, evidence))
      .toMatchObject({ state: "answered", sources: [{ quote: "Code Stromzähler 8341", cited: true }] });
  });
  it("does not repeat a title the note text already opens with", async () => {
    const text = "Code Stromzähler\nArt: Zählercode";
    const db = database(note, [{ page_number: 1, ocr_markdown: text }]);
    expect(await readDocumentEvidence(db.client, "family-a", id, "Stromzähler")).toMatchObject([{ text }]);
  });
  it("adds the title to a note that only has its combined text", async () => {
    const db = database({ ...note, ocr_text: "8341" });
    expect(await readDocumentEvidence(db.client, "family-a", id, "Stromzähler")).toMatchObject([{ page: null, text: "Code Stromzähler\n8341" }]);
  });
  it.each([
    ["a page", (body: string) => database({ ...note, title: "Stromzähler" }, [{ page_number: 1, ocr_markdown: body }])],
    ["the combined text", (body: string) => database({ ...note, title: "Stromzähler", ocr_text: body })],
  ])("keeps the window of a long note on the asked value in %s, not on its title", async (_name, db) => {
    const body = "Füllzeile ".repeat(900) + "Zählercode 8341";
    const [evidence] = await readDocumentEvidence(db(body).client, "family-a", id, "stromzähler zählercode");
    expect(evidence.text.startsWith("Stromzähler\n")).toBe(true);
    expect(evidence.text).toContain("Zählercode 8341");
  });
  it("keeps a scanned page exactly as printed, since its title is generated", async () => {
    const db = database({ ...note, source: "upload" }, [{ page_number: 1, ocr_markdown: "8341" }]);
    expect(await readDocumentEvidence(db.client, "family-a", id, "Stromzähler")).toMatchObject([{ text: "8341" }]);
  });
});

it("reads only a strict validity line from a misclassified ticket, never adjacent credentials", async () => {
  const line = "**Gültig 03.09.2026 bis 30.09.2026**";
  const db = database({ id, title: "Deutschlandticket Hanna", document_type: "credentials" }, [{ page_number: 1, ocr_markdown: "Passwort: NEVER-EXPOSE\n" + line + "\nBenutzername: private@example.test" }]);
  const evidence = await readDocumentEvidence(db.client, "family-a", id, "Ticket");
  expect(evidence).toMatchObject([{ text: line, page: 1 }]);
  expect(verifyDocumentAnswer({ state: "answered", claims: [{ text: "Hannas Ticket gilt bis 30. September 2026.", document_id: id, page_number: 1, quote: line, highlight: "30.09.2026" }] }, evidence)).toMatchObject({ state: "answered" });
});
it("rejects credentials appended to an otherwise valid ticket line", async () => {
  const db = database({ id, title: "Deutschlandticket Hanna", document_type: "credentials" }, [{ page_number: 1, ocr_markdown: "Gültig bis 30.09.2026 Passwort: NEVER-EXPOSE" }]);
  expect(await readDocumentEvidence(db.client, "family-a", id, "Ticket")).toEqual([]);
});
it("allows a specific missing-information answer without invented facts", () => {
  expect(verifyDocumentAnswer({ claims: [], state: "not_found", gap: "In den gelesenen Unterlagen steht kein Kündigungstermin." }, pages)).toMatchObject({ state: "not_found", sources: [] });
  expect(verifyDocumentAnswer({ claims: [], state: "answered", gap: "Fehlt." }, pages)).toHaveProperty("error");
});
it("allows page references in a gap but keeps other numbers out", () => {
  expect(verifyDocumentAnswer({ claims: [], state: "not_found", gap: "Die Anmeldungen auf Seite 1 und 2 nennen keine Gesamtsumme für beide Kinder." }, pages)).toMatchObject({ state: "not_found", sources: [] });
  expect(verifyDocumentAnswer({ claims: [], state: "not_found", gap: "Ich habe die Seiten 3 bis 5 gelesen, dort fehlt der Preis." }, pages)).toMatchObject({ state: "not_found", sources: [] });
  expect(verifyDocumentAnswer({ claims: [], state: "not_found", gap: "Auf Seite 1, 500 Euro fehlt eine Erklärung." }, pages)).toHaveProperty("error");
  expect(verifyDocumentAnswer({ claims: [], state: "not_found", gap: "Es fehlt der Preis für das Jahr 2027." }, pages)).toHaveProperty("error");
});

it("does not turn a validity start into the end of a ticket", () => {
  const quote = "Gültig 03.09.2026 bis 30.09.2026";
  expect(verifyDocumentAnswer({ state: "answered", claims: [{ text: "Das Ticket gilt bis 03.09.2026.", document_id: id, page_number: 1, quote }] }, [{ documentId: id, title: "Ticket", page: 1, text: quote }])).toHaveProperty("error");
});


it("reads other facts from a scanned ticket misclassified as credentials", async () => {
  const text = "Deutschlandticket Hannah\nGültig bis 30.09.2027\nKündigung bis 10.09.2027";
  const db = database({ id, title: "Deutschlandticket Hannah", document_type: "credentials", source: "upload", file_url: "synthetic.pdf", ocr_text: text }, [{page_number:1,ocr_markdown:text}]);
  expect(await readDocumentEvidence(db.client,"family-a",id,"Kündigung")).toMatchObject([{text,hasOriginal:true}]);
});
it("preserves the no-original flag in a verified answer", () => {
  const result = verifyDocumentAnswer(answer, pages.map(page => ({...page,hasOriginal:false})), ["Hannah","Emma"]);
  expect(result).toMatchObject({sources:[{has_original:false}]});
});

it("rejects an address-only answer to a meeting-time question", () => {
  const quote = "Treffpunkt: 08:15 Uhr am Hauptbahnhof, Gleis 7.";
  const pages = [{documentId:id,title:"Klassenfahrt",page:1,text:quote}];
  const claim = {text:"Der Treffpunkt ist am Hauptbahnhof, Gleis 7.",document_id:id,page_number:1,quote};
  expect(verifyDocumentAnswer({state:"answered",claims:[claim]},pages,[],"Und wann ist der Treffpunkt?")).toHaveProperty("error");
  expect(verifyDocumentAnswer({state:"answered",claims:[claim]},pages,[],"Wo ist der Treffpunkt?")).toMatchObject({state:"answered"});
  expect(verifyDocumentAnswer({state:"answered",claims:[{...claim,text:"Der Treffpunkt ist um 08:15 Uhr."}]},pages,[],"Und wann ist der Treffpunkt?")).toMatchObject({state:"answered"});
});

it("reads current family corrections separately from unchanged original evidence", async () => {
  const db = database({ id, title: "Ausflug", document_type: "school", corrections_text: "Familienkorrektur", file_url: "original.pdf" }, [{ page_number: 1, ocr_markdown: "Der Ausflug findet am 01.10.2026 statt." }]);
  const correction = "Aktueller gespeicherter Stand nach Familienkorrektur: Ausflug\nTermin: 2026-10-02";
  const rpc = vi.fn().mockResolvedValue({ data: correction, error: null });
  const result = await readDocumentEvidence({ ...db.client, rpc } as never, "family-a", id, "Ausflug");
  expect(rpc).toHaveBeenCalledWith("document_correction_evidence", { p_document_id: id });
  expect(result).toMatchObject([
    { title: "Familienkorrektur: Ausflug", text: correction, page: null, hasOriginal: false },
    { title: "Ausflug", page: 1, hasOriginal: true, text: "Der Ausflug findet am 01.10.2026 statt." },
  ]);
  expect(verifyDocumentAnswer({ state: "answered", claims: [{ document_id: id, page_number: null, quote: correction, text: "Die Familienkorrektur nennt den 02.10.2026." }] }, result)).toMatchObject({ sources: [{ title: "Familienkorrektur: Ausflug", has_original: false }] });
});
it("fails rather than silently serving old OCR when corrections cannot load", async () => {
  const db = database({ id, title: "Brief", document_type: "letter", corrections_text: "Familienkorrektur" }, []);
  await expect(readDocumentEvidence({ ...db.client, rpc: vi.fn().mockResolvedValue({ data: null, error: new Error("offline") }) } as never, "family", id, "Brief")).rejects.toThrow("Familienkorrektur");
});

describe("past dates stated as if still ahead", () => {
  const today = new Date("2026-10-22T10:00:00Z");

  it.each([
    "Der Kita-Gutschein endet am 31.07.2026.",
    "Hannahs Ticket gilt bis 31. Juli 2026.",
    "Die Rechnung ist am 2026-09-01 fällig.",
  ])("flags %s", (sentence) => {
    expect(pastDateStatedAsFuture(sentence, today)).not.toBeNull();
  });

  it.each([
    "Der Kita-Gutschein ist am 31.07.2026 abgelaufen.",
    "Der Gutschein galt bis 31.07.2026.",
    "Das Ticket gilt bis 31.08.2027.",
    "Der Elternabend war am 03.05.2026.",
    "Die Bewilligung wurde zum 31.07.2026 aufgehoben.",
    "Eingang am 01.07.2026.",
  ])("accepts %s", (sentence) => {
    expect(pastDateStatedAsFuture(sentence, today)).toBeNull();
  });

  it("makes the claim check ask for the tense that is true today", () => {
    const expired = "Hannahs Deutschlandticket: gültig bis 31.08.2026.";
    const expiredPages: DocumentEvidence[] = [{ documentId: id, title: "Abo-Bestätigung Hannah", page: 2, text: expired }];
    const stale = { claims: [{ text: "Hannahs Ticket gilt bis zum 31.08.2026.", document_id: id, page_number: 2, quote: expired }], state: "answered" };
    expect(verifyDocumentAnswer(stale, expiredPages, ["Hannah"], "", { today })).toMatchObject({ error: expect.stringContaining("Vergangenheit") });
    const current = { claims: [{ text: "Hannahs Ticket galt bis zum 31.08.2026.", document_id: id, page_number: 2, quote: expired }], state: "answered" };
    expect(verifyDocumentAnswer(current, expiredPages, ["Hannah"], "", { today })).not.toHaveProperty("error");
  });
});

it("does not accept Hannah's ticket as a complete answer about Emma", () => {
  expect(verifyDocumentAnswer(answer, pages, ["Hannah", "Emma"], "Wann läuft Emmas Ticket ab?")).toHaveProperty("error");
});

it("does not pass a date alone as a clock time", () => {
  const passage = "Elternabend am 15.09.2027 um 19:30 Uhr.";
  const claims = [{ document_id: id, page_number: 2, text: "Der Elternabend ist am 15.09.2027.", quote: passage }];
  expect(verifyDocumentAnswer({ claims, state: "answered" }, [{ ...pages[0], text: passage }], [], "Um wie viel Uhr ist der Elternabend?")).toHaveProperty("error");
});

describe("conflicting years on a scanned date", () => {
  it.each([undefined, 1])("reports both readings for page %s without declaring either definitive", async (page) => {
    const db = database({ id, title: "Rückgabe", page_count: 1, document_type: "letter", summary: "Rückgabe am 22. September 2026." },
      [{ page_number: 1, ocr_markdown: "Rückgabe 22. Sep. 2020" }]);
    const pages = await readDocumentEvidence(db.client, "family-a", id, "Wann ist die Rückgabe?", page);
    const result = verifyDocumentAnswer({ state: "answered", claims: [{
      document_id: id, page_number: 1, quote: "Rückgabe 22. Sep. 2020", text: "Die Rückgabe war am 22. Sep. 2020.",
    }] }, pages);
    expect(result).toMatchObject({ state: "conflict", sources: [{ quote: "Rückgabe 22. Sep. 2020" }] });
    if ("error" in result) throw new Error(result.error);
    expect(result.text).toMatch(/2020.*2026/s);
    expect(result.text).toContain("Original");
    expect(result.text).not.toContain("Die Rückgabe war");
  });

  it("does not confuse two explicit dates in a contract with inconsistent years", async () => {
    const db = database({ id, title: "Vertrag", document_type: "contract", summary: "Ende 22.09.2026" },
      [{ page_number: 1, ocr_markdown: "Beginn 22.09.2020, Ende 22.09.2026" }]);
    const pages = await readDocumentEvidence(db.client, "family-a", id, "Wann begann der Vertrag?");
    expect(verifyDocumentAnswer({ state: "answered", claims: [{
      document_id: id, page_number: 1, quote: "Beginn 22.09.2020", text: "Beginn war am 22.09.2020.",
    }] }, pages)).toMatchObject({ state: "answered" });
  });
});

describe("stamp comparisons from verified claims", () => {
  const question = "Stimmen das Jahr auf dem Stempel und das in der Zusammenfassung überein?";
  const stamp = "Stempel: 12.10.2025";
  const args = { state: "answered", claims: [
    { text: "Das Datum stimmt überein.", quote: stamp, document_id: id, page_number: 1 },
  ] };

  it.each(["Unterschrift unleserlich.", "Die Unterschrift ist nicht lesbar."])(
    "distinguishes an unreadable signature from an uncertain stamp in %s", async note => {
      const db = database({ id, title: "Rückgabe", document_type: "letter", summary: "Rückgabe am 12.10.2025." },
        [{ page_number: 1, ocr_markdown: stamp + "\n" + note }]);
      const evidence = await readDocumentEvidence(db.client, "family-a", id, question);
      expect(verifyDocumentAnswer(args, evidence, [], question)).toMatchObject({ state: "answered" });
    },
  );

  it("uses only the cited document when an unrelated receipt is also retrieved", () => {
    const evidence = [
      { documentId: id, page: 1, title: "Rückgabe", text: stamp, matchingSummaryDate: "12.10.2025" },
      { documentId: "other", page: 1, title: "Quittung", text: "Beleg 2024" },
    ];
    expect(verifyDocumentAnswer(args, evidence, [], question)).toMatchObject({
      state: "answered", sources: [{ document_id: id, quote: "12.10.2025" }],
    });
  });
});
