// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { capturePreview } from "@/lib/agent/capture";
import { cardCopy } from "@/lib/agent/card-copy";
import { reviewDialogue } from "@/lib/agent/dialogue-review";
import { answerFromFile } from "@/lib/agent/document-answer";
import { observeHouseholdNote } from "@/lib/agent/observe-household";
import { planOverview } from "@/lib/agent/overview";
import { ordinaryReminder, planTurn } from "@/lib/agent/plan";
import { temporaryAnswer } from "@/lib/agent/temporary";
import { searchTerms } from "@/lib/family-memory/semantic";
import { extractDraft } from "@/lib/week/extract";
import { understandSequence } from "@/lib/whatsapp/fragments";
import { understand } from "@/lib/whatsapp/intent";
import { repairVoice, retryVoice } from "@/lib/whatsapp/voice-repair";
import { runExtraction } from "../extraction";
import { extractEmailSuggestions } from "../inbound-email-insights";
import { expandQuery } from "../query-expansion";
import { rerankResults } from "../reranking";

vi.mock("@/lib/analytics/api-usage", async () => (await import("../evals/live-fetch")).liveUsage());

// Opt-in. One small, unambiguous set per instruction, with invented data only.
const live = describe.runIf(process.env.ORDILO_PROMPT_MODEL === "1");
const actor = "synthetic";
const received = "2027-03-01T09:00:00.000Z"; // Monday

live("answers with the real model", () => {
  it("sorts loose thoughts without changing a word", async () => {
    let quotes: string[] = [];
    const text = "Milch kaufen. Am Freitag ist Elternabend. Vielleicht machen wir im Sommer eine Radtour.";
    const unavailable = vi.fn();
    const preview = await capturePreview(actor, text, unavailable, (rows) => (quotes = rows));
    expect(unavailable).not.toHaveBeenCalled();
    expect(quotes).toHaveLength(3);
    expect(preview).toMatch(/\*Aufgaben\*\n1\. Milch kaufen\./u);
  }, 40_000);

  it("checks a revised calculation against the current request", async () => {
    const answer = await reviewDialogue({
      current: "Actually, 4 children. How many in total? Just the number in digits.",
      previous: { question: "3 children get 6 cards each. How many cards?", answer: "18" },
      style: "short", pending: false, hasPrivateContext: false,
    }, {
      mode: "reason", stance: "correction", language: "en", certainty: "clear",
      retention: "conversation", reply: "18",
    }, "18", AbortSignal.timeout(15_000));
    expect(answer).toBe("24");
  }, 20_000);

  it.each([
    ["de", "Nora und Max gehen zum Konzert.", "Max hat abgesagt. Nora geht trotzdem.", "Wer geht hin?",
      "Nora geht. Max hat abgesagt.", true],
    ["en", "Nora and Max will go to the fair.", "Max had to cancel. Nora is still going.", "Who is going?",
      "Max is going and Nora cancelled.", false],
  ] as const)("checks updated attendance against the speaker's timeline in %s", async (language, text, update, current, draft, correct) => {
    const checked = await reviewDialogue({
      current, style: "short", pending: false, hasPrivateContext: false, familyTools: true,
      earlier: [{ text, at: received, state: "reported" }],
      previous: { question: update, answer: "OK." }, previousAt: received, previousState: "correction",
    }, {
      mode: "talk", stance: "question", language, certainty: "clear", retention: "conversation", reply: draft,
    }, draft, AbortSignal.timeout(15_000));
    if (correct) expect(checked).toBe(draft);
    else {
      expect(checked).toBeTruthy();
      expect(checked).not.toBe(draft);
      expect(checked).toMatch(/Nora (?:is |will |still |plans |goes|alone)|only Nora/iu);
      expect(checked).not.toMatch(/Max (?:is still going|will go)|Nora (?:has |had to )?cancel/iu);
    }
  }, 20_000);

  it("answers a one-off question", async () => {
    const unavailable = vi.fn();
    expect(await temporaryAnswer(actor, "Wie viele Minuten hat eine Stunde?", unavailable)).toMatch(/60|sechzig/iu);
    expect(unavailable).not.toHaveBeenCalled();
  }, 30_000);

  it("quotes the passage that answers and admits a gap", async () => {
    const choices = ["Die Betreuung kostet 80 Euro im Monat.", "Die Kita schließt freitags um 15 Uhr."].map((text) => ({ page: 1, text }));
    expect(await answerFromFile(actor, "When does it close on Fridays?", choices)).toContain("15 Uhr");
    expect(await answerFromFile(actor, "Wer leitet die Kita?", choices)).toContain("keine eindeutige Antwort");
  }, 40_000);

  it("sums up several sources instead of falling back to the plain list", async () => {
    const read = (data: unknown) => ({ description: "", input: z.object({}).loose(), read: async () => data });
    const { text } = await planOverview(actor, { current: "How full is my week and how long is the shopping list?" }, "en",
      { sources: ["busyDays", "shoppingOverview"], from: "2027-03-01", through: "2027-03-07" },
      { busyDays: read({ occupied: ["2027-03-02", "2027-03-04"] }), shoppingOverview: read({ openItems: 4 }) },
      AbortSignal.timeout(20_000));
    expect(text).toMatch(/\b(?:4|four)\b/iu);
    expect(text).not.toContain(" · ");
  }, 40_000);

  it("asks about the unclear part of a voice note without promising anything", async () => {
    const unavailable = vi.fn();
    const reply = await repairVoice(actor, "Please remind me on […] to call the dentist.", unavailable);
    expect(unavailable).not.toHaveBeenCalled();
    expect(reply).not.toBe(retryVoice);
    expect(reply).not.toMatch(/reminder (?:is )?set|I(?:'ll| will) remind/iu);
  }, 20_000);

  it.each(["en", "tr"].flatMap((language) => (["timeline", "notes", "noteReplies", "style"] as const)
    .map((group) => [language, group] as const)))("translates to %s: %s", async (language, group) => {
    const german = (await cardCopy(group, "de")).labels;
    const { locale, labels } = await cardCopy(group, language, actor);
    expect(locale).toBe(language);
    expect(labels).not.toEqual(german);
  }, 40_000);

  it.each([
    ["Schreib auf, dass ich morgen das Paket hole.", { action: "create", due: "2027-03-02" }],
    ["Add a task to call the dentist tomorrow.", { action: "create", due: "2027-03-02" }],
    ["Welche Aufgaben haben keine Frist?", { action: "list", dueFilter: "undated" }],
    ["Yapılacaklar listemde ne var?", { action: "list" }],
  ])("plans a task request: %s", async (text, expected) => {
    const plan = await planTurn(actor, { text, received, pendingCount: 0 });
    expect(plan).toMatchObject([expected]);
  }, 60_000);

  it("checks a reminder against its request", async () => {
    const text = "Erinnere mich morgen um 8 Uhr an die Sporttasche.";
    expect(await ordinaryReminder(actor, text, { text: "Sporttasche", at: "2027-03-02T07:00:00.000Z" }, received)).toBe(true);
    expect(await ordinaryReminder(actor, text, { text: "Zahnarzt anrufen", at: "2027-03-02T07:00:00.000Z" }, received)).toBe(false);
  }, 20_000);

  it("learns lasting household facts only", async () => {
    expect(await observeHouseholdNote(actor, "Die Müllabfuhr kommt bei uns immer mittwochs.", [])).toMatchObject({ intent: "add" });
    expect(await observeHouseholdNote(actor, "The spare key is behind the flower pot in the shed.", [])).toMatchObject({ intent: "add" });
    expect(await observeHouseholdNote(actor, "Die Waschmaschine läuft wieder.", ["Waschmaschine ist kaputt."]))
      .toMatchObject({ intent: "remove", replaceIndex: 0 });
    expect(await observeHouseholdNote(actor, "Bin gleich da, es regnet gerade.", [])).toMatchObject({ intent: "ignore" });
  }, 50_000);

  it("joins one thought and keeps separate ones apart", async () => {
    expect(await understandSequence(actor, { current: "Kannst du mir morgen", following: ["eine Erinnerung um 8 Uhr für die Sporttasche setzen?"] }))
      .toMatchObject({ take: 1, meaning: "continuation" });
    expect(await understandSequence(actor, { current: "Wie wird Pfannkuchenteig luftig?", following: ["Und wann ist eigentlich der Elternabend?"] }))
      .toMatchObject({ take: 0, meaning: "separate" });
  }, 20_000);

  it("reads the simple task wish", async () => {
    const [wish] = await understand(actor, received, "Erinnere mich am Freitag an den Kuchen.");
    expect(wish).toMatchObject({ action: "create", due: "2027-03-05" });
    expect(wish.title).toMatch(/Kuchen/iu);
  }, 30_000);

  it("reads a receipt and a recipe", async () => {
    const receipt = await extractDraft(actor, "receipt", "test", "Markt Beispiel\n26.02.2027\nMilch 1 l 1,29\nBrot 1 Stück 2,50\nSumme 3,79 EUR", "2027-03-01");
    expect(receipt).toMatchObject({ day: "2027-02-26", total: 379 });
    expect(receipt.lines.map((line) => line.cents)).toEqual([129, 250]);
    const recipe = await extractDraft(actor, "recipe", "test", "Pfannkuchen für 4 Personen, 20 Minuten. 250 g Mehl, 500 ml Milch, 3 Eier. Alles verrühren und in der Pfanne backen.", "2027-03-01");
    expect(recipe).toMatchObject({ servings: 4, minutes: 20 });
    expect(recipe.lines).toHaveLength(3);
  }, 60_000);

  it("widens a search in both retrieval paths", async () => {
    expect((await searchTerms(actor, "Wo ist das Ding zum Löcher in die Wand machen?", 20)).join(" ")).toMatch(/bohr/iu);
    expect((await expandQuery("Kita")).expansions.join(" ")).toMatch(/Kinder|Krippe|Hort|Tages/iu);
  }, 30_000);

  it("ranks the matching paper and drops the wrong one", async () => {
    const paper = (document_id: string, title: string, chunk_text: string) => ({ document_id, title, chunk_text, score: 0.5, source: "semantic" });
    const ranked = await rerankResults("Stromrechnung", [
      paper("a", "Impfpass Mira", "Impfungen gegen Tetanus."), paper("b", "Rechnung Stadtwerke", "Stromrechnung 2026, Abschlag 60 Euro."),
    ] as Parameters<typeof rerankResults>[1]);
    expect(ranked.map((row) => row.document_id)).toEqual(["b"]);
  }, 20_000);

  it("finds the appointment in an email and ignores advertising", async () => {
    const mail = { from: "praxis@example.org", today: "2027-03-01", memberNames: ["Emma"] };
    const [visit] = await extractEmailSuggestions({ ...mail, subject: "Ihr Termin",
      bodyText: "Guten Tag, die U7-Untersuchung für Emma ist am Dienstag, 9. März 2027 um 10:30 Uhr. Bitte bringen Sie das gelbe Heft mit." });
    expect(visit).toMatchObject({ kind: "calendar_event", date: "2027-03-09", start_time: "10:30" });
    expect(visit.title).toMatch(/Emma/u);
    expect(await extractEmailSuggestions({ ...mail, from: "news@example.org", subject: "20 % auf alles",
      bodyText: "Nur diese Woche: 20 % Rabatt auf Gartenmöbel. Jetzt im Shop stöbern." })).toEqual([]);
  }, 60_000);

  it.each([
    ["# Vorläufige Fahrkarte\nDeutschlandticket für Schüler. Fahrgast: Testkind. Gültig 03.09.2027 bis 30.09.2027. QR-Code für die Kontrolle.", "other"],
    ["# Fahrschein\nDeutschlandticket. Gültigkeit: 01.10.2027 bis 31.10.2027. Barcode auf dem Handy bei der Kontrolle vorzeigen. Nicht übertragbar.", "other"],
    ["# Zugang zum Fahrkartenportal\nBenutzername: synthetic@example.com\nPasswort: SYNTHETIC-TEST-ONLY\nHier wird das Deutschlandticket verwaltet.", "credentials"],
    ["# Schulportal Zugangsdaten\nBenutzername: SYNTHETIC-USER\nZugangscode: SYNTHETIC-CODE\nBitte mit diesen Angaben anmelden.", "credentials"],
    ["# Rechnung\nStadtwerke Beispiel. Rechnungsnummer 1. Strom 2026. Bitte zahlen Sie 60,00 EUR bis zum 15.03.2027.", "invoice"],
  ])("recognizes the kind of paper: %s", async (text, expected) => {
    const analysis = await runExtraction(text, { members: [], categories: [], knowledgeNodes: [] });
    expect(analysis.document_type).toBe(expected);
  }, 90_000);
});
