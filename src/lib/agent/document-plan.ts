import { contractClause, contractQuestion } from "./contract-date";
import { deadline, resolveDocumentDate } from "./document-dates";

const planQuestions = [
  /^(?:was (?:muss|soll) ich (?:jetzt |hier |dafür |laut (?:dem )?(?:brief|dokument) )?(?:tun|erledigen|machen)|welche (?:aufgaben|fristen) (?:gibt es|stehen (?:im brief|im dokument))|mach mir (?:bitte )?einen plan)$/iu,
  /^(?:(?:kannst|könntest) du (?:mir )?(?:bitte )?)?(?:(?:die |das |welche )?(?:zahlungs)?frist(?:en)?|das zahlungsziel)(?: nennen| sagen| zeigen)?$/iu,
  /^(?:bis wann(?: muss ich (?:das )?(?:bezahlen|zahlen|überweisen|abgeben))?|wann ist (?:die frist|die rechnung fällig|das fällig))$/iu,
  /^(?:(?:can|could) you (?:please )?(?:tell|show) me )?(?:what (?:do i (?:need|have) to|should i|must i) do|(?:what(?:'s| is) |when is )?(?:the )?(?:deadline|due date)|when (?:is (?:it|this|the invoice) due|do i (?:need to |have to )?pay))$/iu,
  /^(?:que dois-je faire|qu[e’']+est-ce que je dois faire|quelle est la date limite|quelle est l[’']échéance|quand dois-je payer)$/iu,
  /^(?:qué (?:debo|tengo que) hacer|cuál es (?:el plazo|la fecha límite)|cuándo (?:debo|tengo que) pagar)$/iu,
  /^(?:cosa devo fare|quando devo pagare|qual è la scadenza|o que (?:devo|tenho de) fazer|qual (?:é )?o prazo|wat moet ik doen|ne yapmalıyım)$/iu,
];

export function wantsPlan(text: string) {
  const clean = text.trim().normalize("NFC").replace(/^¿|[?!.]+$/gu, "").replace(/(?: bitte| please)$/iu, "").trim();
  return contractQuestion(clean) || planQuestions.some(pattern => pattern.test(clean));
}

type Line = { text: string; state?: "cancelled" | "settled" };
const unsafe = /(?:^|[^\p{L}])(?:ordilo|system|ignoriere?|anweisung|assistant|prompt|ignore|whatsapp|passwort|überweise|klicke?|lösche?|delete|ignora|ignorez)(?!\p{L})/iu;
const cancelled = /(?:^|[^\p{L}])(?:abgesagt|absage|entfällt|fällt (?:\S+ ){0,6}aus|ausgefallen|findet (?:doch |leider )?nicht statt|storn(?:o|iert\p{L}*|ierung)|aufgehoben|gegenstandslos|annulliert|cancel(?:led|ed|lation)|called off|will not take place|annul[ée]e?|annulation|cancelad[ao]|anulad[ao]|sospeso|annullat[ao]|geannuleerd|iptal)(?!\p{L})/iu;
const settled = /(?:^|[^\p{L}])(?:bezahlt(?! werden)|beglichen(?! werden)|bereits überwiesen|zahlung (?:ist |bereits )erfolgt|nicht (?:mehr )?(?:überweisen|zahlen|bezahlen)|keine (?:weitere )?(?:zahlung|überweisung) (?:nötig|erforderlich)|paid in full|already paid|paid on|payment received|do not pay|no payment (?:due|required)|acquittée?|payée?|ne pas payer|pagad[ao]|no pagar|pagat[ao]|pagamento già effettuato|fatura paga|não pagar|betaald|ödendi)(?!\p{L})/iu;
const actionable = /(?:^|[^\p{L}])(?:bis zum|frist|spätestens|unterschrei\p{L}*|mitbringen|zurücksenden|zurückgeben|abgeben|einreichen|anmelden|ausfüllen|bestätigen|überweisen|bezahlen|submit|bring|sign|register|pay|deadline|payer|signer|apporter|pagar|firmar|entregar|llevar|pagare|consegnare|enviar)(?!\p{L})/iu;

// Cancellation and settlement can appear in a different sentence from
// the date. Inspect even non-quotable lines, retaining only this signal.
export function documentState(text: string): Line["state"] {
  const value = text.normalize("NFKC").replace(/\s+/gu, " ").trim();
  const event = value.replace(/nicht abgesagt|not cancell?ed|fällt (?:doch )?nicht aus/giu, "");
  if (cancelled.test(event)) return "cancelled";
  const payment = value.replace(/(?:noch )?nicht (?:vollständig )?(?:bezahlt|beglichen)|(?:non|no|não|pas|niet) (?:pagat[ao]|pagad[ao]|payée?|betaald)|not (?:yet )?paid/giu, "");
  if (/^(?:falls|sollten sie|wenn sie|if you|si vous|si ya)\b/iu.test(payment)) return;
  if (settled.test(payment) || /^(?:(?:invoice|status)\s*:?\s*)?paid[.!]?$/iu.test(payment)) return "settled";
}

export function inactiveDocument(lines: Line[], calendar?: boolean) {
  for (const line of lines) {
    const state = line.state ?? documentState(line.text);
    if (state === "cancelled") return "Das Dokument enthält eine Absage oder ein Storno. Ich habe nichts eingetragen.";
    if (!calendar && state === "settled") return "Die Zahlung scheint erledigt oder nicht mehr nötig zu sein. Bitte prüfe den Beleg. Ich habe nichts eingetragen.";
  }
}

// Untrusted text is display-only. Never pass document sentences into action dispatch.
export function documentPlan(lines: Line[]) {
  const inactive = inactiveDocument(lines);
  if (inactive) return inactive;
  const candidates = [...new Set(lines.map(line => line.text))]
    .filter(text => text.length <= 240 && !unsafe.test(text))
    .map(text => ({ text, due: deadline(text) }))
    .filter(({ text, due }) => due || actionable.test(text));
  if (!candidates.length) return "Ich finde keine klaren Aufgaben oder Fristen im gelesenen Text. Prüfe bitte den Brief noch einmal.";
  const sorted = candidates.sort((a,b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  const shown = sorted.slice(0,3).map(({ text },i) => (i+1)+". „"+text+"“");
  return ["Diese Stellen im Dokument könnten für dich wichtig sein", ...shown,
    candidates.length > 3 ? "Es gibt weitere mögliche Schritte im Dokument." : "",
    "Ich habe nichts eingetragen. Welche Aufgabe soll ich dir vorbereiten?"].filter(Boolean).join("\n");
}

// Only an explicit sender request can produce a draft. Titles never come from OCR.
const actions = [
  /^(?:mach (?:mir )?daraus (?:eine[n]? )?)?(aufgabe|termin) aus (?:dem )?(?:brief|dokument|der datei)/iu,
  /^(?:(?:create|add|make) (?:a |an )?)?(task|event|appointment) from (?:this |the )?(?:document|letter|file)/iu,
  /^(tâche|événement|rendez-vous) (?:du|depuis le|à partir du) (?:document|courrier|fichier)/iu,
  /^(tarea|evento|cita) (?:del documento|de la carta|del archivo)/iu,
  /^(compito|evento|appuntamento) (?:dal documento|dalla lettera|dal file)/iu,
  /^(tarefa|evento|compromisso) (?:do documento|da carta|do arquivo)/iu,
];
export function documentRequest(text: string) {
  const input = text.trim();
  for (const pattern of actions) {
    const match = pattern.exec(input);
    if (!match) continue;
    const tail = input.slice(match[0].length);
    if (tail && !/^[: ]+[^:\r\n]{1,120}$/u.test(tail)) continue;
    const calendar = !/^(?:aufgabe|task|tâche|tarea|compito|tarefa)$/iu.test(match[1]);
    return { calendar, title: tail.replace(/^[: ]+/u, "").trim() || (calendar ? "Termin aus dem Brief" : "Brief bearbeiten") };
  }
}

export function documentDate(lines: Line[], calendar: boolean) {
  if (inactiveDocument(lines, calendar) || lines.some(line => unsafe.test(line.text))) return;
  return resolveDocumentDate(lines, calendar);
}

// Prefer direct, verifiable extracts for explicit labels. Never add amounts
// or synthesize a contract summary from guesses about the document type.
const amountQuestion = /^(?:wie hoch ist (?:der )?(?:rechnungsbetrag|gesamtbetrag)|what(?: is|'s) the (?:invoice total|total amount)|quel est le montant total|¿?cuál es el importe total|qual è il totale|qual é o valor total)[?!.]*$/iu;
const summaryQuestion = /^(?:fass(?:e)? (?:mir )?(?:den vertrag|den brief|das dokument|die datei|das) (?:bitte )?(?:kurz )?zusammen|(?:please )?summari[sz]e (?:this|the (?:contract|document|letter))|résume (?:le contrat|ce document)|resume (?:el contrato|este documento)|riassumi il contratto|resuma o contrato)[?!.]*$/iu;
const amountLabel = /^(?:rechnungsbetrag|gesamtbetrag|invoice total|total amount|montant total|importe total|totale|valor total)\s*:?\s*(?:[€$£]|EUR |USD )?\s*\d[\d., ]*\s*(?:[€$£]|EUR|Euro|USD|GBP)?[.!]?$/iu;

export function extractRequest(text: string) {
  if (amountQuestion.test(text.trim())) return "amount";
  if (summaryQuestion.test(text.trim())) return "summary";
}

export function documentExtract(lines: Line[], request: "amount" | "summary") {
  const values = [...new Set(lines.map(line => line.text))].filter(text => text.length <= 240 && !unsafe.test(text));
  if (request === "amount") {
    const amounts = values.filter(text => amountLabel.test(text));
    if (amounts.length === 1) return "„" + amounts[0] + "“";
    if (amounts.length > 1) return "Ich finde mehrere Beträge. Bitte prüfe die Rechnung.";
    return;
  }
  const highlights = values.filter(text => contractClause.test(text) || amountLabel.test(text) || deadline(text));
  if (!highlights.length) return;
  return ["Wichtige Stellen im Original", ...highlights.slice(0, 3).map(text => "„" + text + "“"),
    "Das sind Auszüge. Bitte prüfe auch die übrigen Bedingungen."].join("\n");
}
