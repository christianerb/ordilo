import { documentState, type DocumentState } from "./document-state";
import { contractClause, contractQuestion } from "./contract-date";
import { deadline } from "./document-dates";

const planQuestions = [
  /^(?:was (?:muss ich|soll ich|müssen wir|sollen wir) (?:jetzt |hier |dafür |laut (?:dem )?(?:brief|dokument) )?(?:tun|erledigen|machen)|welche (?:aufgaben|fristen) (?:gibt es|stehen (?:im brief|im dokument))|mach mir (?:bitte )?einen plan|(?:muss ich|müssen wir) (?:da |hier )?(?:was|etwas) (?:tun|machen|unterschreiben|abgeben|bezahlen|mitbringen))$/iu,
  /^(?:(?:kannst|könntest) du (?:mir )?(?:bitte )?)?(?:(?:die |das |welche )?(?:zahlungs)?frist(?:en)?|das zahlungsziel)(?: nennen| sagen| zeigen)?$/iu,
  /^(?:bis wann(?: (?:muss ich|müssen wir) (?:das )?(?:bezahlen|zahlen|überweisen|abgeben))?|wann ist (?:die frist|die rechnung fällig|das fällig))$/iu,
  /^(?:(?:can|could) you (?:please )?(?:tell|show) me )?(?:what (?:do i (?:need|have) to|should i|must i) do|(?:what(?:'s| is) |when is )?(?:the )?(?:deadline|due date)|when (?:is (?:it|this|the invoice) due|do i (?:need to |have to )?pay))$/iu,
  /^(?:que dois-je faire|qu[e’']+est-ce que je dois faire|quelle est la date limite|quelle est l[’']échéance|quand dois-je payer)$/iu,
  /^(?:qué (?:debo|tengo que) hacer|cuál es (?:el plazo|la fecha límite)|cuándo (?:debo|tengo que) pagar)$/iu,
  /^(?:cosa devo fare|quando devo pagare|qual è la scadenza|o que (?:devo|tenho de) fazer|qual (?:é )?o prazo|wat moet ik doen|ne yapmalıyım)$/iu,
];

export function wantsPlan(text: string) {
  const clean = text.trim().normalize("NFC").replace(/^¿|[?!.]+$/gu, "").replace(/(?: bitte| please)$/iu, "").trim();
  return contractQuestion(clean) || planQuestions.some(pattern => pattern.test(clean));
}

type Line = { text: string; state?: DocumentState };
const unsafe = /(?:^|[^\p{L}])(?:ordilo|system|ignoriere?|anweisung|assistant|prompt|ignore|whatsapp|passwort|überweise|klicke?|lösche?|delete|ignora|ignorez)(?!\p{L})/iu;
// A quote with a link or a command could pass for a message from Ordilo.
export const quotable = (text: string) => text.length <= 240 && !unsafe.test(text);
const actionable = /(?:^|[^\p{L}])(?:bis zum|frist|spätestens|unterschrei\p{L}*|mitbringen|zurücksenden|zurückgeben|abgeben|einreichen|anmelden|ausfüllen|bestätigen|überweisen|bezahlen|submit|bring|sign|register|pay|deadline|payer|signer|apporter|pagar|firmar|entregar|llevar|pagare|consegnare|enviar)(?!\p{L})/iu;

const cautions: Record<DocumentState, string> = {
  cancelled: "Prüfe zuerst diese Stelle. Sie könnte eine Absage sein.",
  settled: "Prüfe zuerst diese Stelle. Die Zahlung könnte schon erledigt sein.",
};

// Untrusted text is display-only. Never pass document sentences into action dispatch.
export function documentPlan(lines: Line[]) {
  // A pattern cannot tell a dropped fee from a cancelled event. Show the
  // passage next to the remaining steps instead of claiming either.
  const flagged = lines.map(({ text, state }) => ({ text, state: state ?? documentState(text) })).find(line => line.state);
  const candidates = [...new Set(lines.map(line => line.text))].filter(text => text !== flagged?.text && quotable(text))
    .map(text => ({ text, due: deadline(text) }))
    .filter(({ text, due }) => due || actionable.test(text));
  const caution = flagged?.state && [cautions[flagged.state],
    flagged.text && quotable(flagged.text) ? "„" + flagged.text + "“" : ""];
  if (!candidates.length) return caution ? [...caution, "Ich habe nichts eingetragen."].filter(Boolean).join("\n") : "Ich finde keine klaren Aufgaben oder Fristen im gelesenen Text. Prüfe bitte den Brief noch einmal.";
  const sorted = candidates.sort((a,b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  const shown = sorted.slice(0,3).map(({ text },i) => (i+1)+". „"+text+"“");
  return [...caution || [], "Diese Stellen im Dokument könnten für dich wichtig sein", ...shown,
    candidates.length > 3 ? "Es gibt weitere mögliche Schritte im Dokument." : "",
    "Ich habe nichts eingetragen." + (caution ? "" : " Welche Aufgabe soll ich dir vorbereiten?")].filter(Boolean).join("\n");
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
const helper = String.raw`(?:bitte )?(?:(?:kannst|könntest|würdest) du )?(?:(?:trag|mach|leg|erstell|übernimm|schreib)e? )?(?:(?:mir|uns|bitte) ){0,2}`;
const ending = String.raw`(?:,? (?:bitte |in (?:den|unseren) (?:familien)?kalender )*(?:ein|an|eintragen|anlegen|erstellen|machen|übernehmen))?(?: bitte)?[.!?]*$`;
const spokenRequest = new RegExp("^" + helper + String.raw`(?:den|die|eine[n]?) (termin|aufgabe) aus (?:dem|der|diesem|dieser|meinem|meiner) (?:brief|elternbrief|dokument|schreiben|einladung|datei|rechnung)` + ending, "iu");
const quotedRequest = new RegExp("^" + helper + String.raw`(?:daraus (?:(?:bitte|mir|uns) ){0,2}eine[n]? (termin|aufgabe)|das in (?:den|unseren) (?:familien)?kalender)` + ending, "iu");

// "daraus" only names a document when the message quotes one.
export function documentRequest(text: string, quoted = false) {
  const input = text.trim();
  for (const pattern of actions) {
    const match = pattern.exec(input);
    if (!match) continue;
    const tail = input.slice(match[0].length);
    if (tail && !/^[: ]+[^:\r\n]{1,120}$/u.test(tail)) continue;
    const calendar = !/^(?:aufgabe|task|tâche|tarea|compito|tarefa)$/iu.test(match[1]);
    const title = tail.replace(/^[: ]+/u, "").trim();
    return { calendar, title: title || (calendar ? "Termin aus dem Brief" : "Brief bearbeiten"),
      ...(calendar && title && { customTitle: true }) };
  }
  const match = spokenRequest.exec(input) ?? (quoted ? quotedRequest.exec(input) : null);
  if (!match) return;
  const calendar = match[1]?.toLowerCase() !== "aufgabe";
  return { calendar, title: calendar ? "Termin aus dem Brief" : "Brief bearbeiten" };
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
  const values = [...new Set(lines.map(line => line.text))].filter(quotable);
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
