// A policy, a conditional reminder and a statement of fact may all contain
// the same participle. Scope modality and negation to the assertion, so a
// separate sentence can still cancel a date or acknowledge a payment.
export type DocumentState = "cancelled" | "settled";

const clauseBreak = /[,;\n]+|(?<=[.!?])\s+|\s+(?:aber|jedoch|but|however|mais|pero|ma|mas)\s+/iu;
const conditional = /(?:^|[^\p{L}])(?:falls|wenn|sofern|sollten?|im falle?|für den fall|bei (?:einer )?(?:absage|stornierung)|if|unless|in case|in the event|should (?:you|the)|si|en cas|en caso|se|caso|indien|als|eğer)(?!\p{L})/iu;
const possible = /(?:^|[^\p{L}])(?:kann|können|könnte|könnten|möglich|zulässig|kostenfrei|gegebenenfalls|eventuell|can|may (?:be|have)|might|could|possible|policy|free (?:of charge|until)|peut|peuvent|pourrait|puede|posible|può|pode|mogelijk)(?!\p{L})/iu;
const cancellationHeading = /^(?:absage|storno|stornierung|cancellation|annulation|cancelación|annullamento|cancelamento)(?:\s*[:–-]|[.!]?$)/iu;
const cancelled = /(?:^|[^\p{L}])(?:abgesagt|stornierung (?:ist )?(?:erfolgt|bestätigt)|entfällt|fällt (?:\S+ ){0,6}aus|ausgefallen|findet (?:doch |leider )?nicht statt|storniert\p{L}*|aufgehoben|gegenstandslos|annulliert|cancell?ed|called off|will not take place|annulée?|cancelad[ao]|anulad[ao]|sospeso|annullat[ao]|geannuleerd|iptal edildi)(?!\p{L})/iu;
const eventNegated = /(?:^|\s)(?:nicht|keine?|not|never|no|non|pas|não|niet)(?: \S+){0,3} (?:abgesagt|storniert\p{L}*|annulliert|aufgehoben|ausgefallen|aus|cancell?ed|called off|annulée?|cancelad[ao]|anulad[ao]|annullat[ao]|geannuleerd)(?!\p{L})/iu;

// A participle alone inside a sentence is not evidence of payment. Require
// a receipt, status field or affirmative completed action. Future obligations
// and questions are not receipts, even when they use the same verb.
const obligation = /(?:^|\s)(?:muss|müssen|soll|sollen|sollte|bis|spätestens|sein|werden|müsste|must|shall|should|needs? to|to be|by|doit|doivent|avant|debe|deberá|antes de|deve|entro|até|moet)(?!\p{L})/iu;
const paymentWord = /(?:^|[^\p{L}])(?:bezahlt|beglichen|überwiesen|paid|acquittée?|payée?|pagad[ao]|pagat[ao]|paga|betaald|ödendi)(?!\p{L})/iu;
const receipt = [
  /^(?:(?:status|zahlungsstatus|payment status|rechnung|invoice|facture|factura|fattura|fatura)\s*[:–-]?\s*)?(?:bezahlt|beglichen|paid|payée?|pagad[ao]|pagat[ao]|paga|betaald|ödendi)[.!]?$/iu,
  /\b(?:(?:wurde[n]?|ist|sind|war|haben|hat) (?:\S+ ){0,5}|bereits |vollständig )(?:bezahlt|beglichen|überwiesen)\b|\b(?:bezahlt|beglichen|überwiesen) am\b|\bzahlung (?:ist |bereits )?(?:eingegangen|erhalten|bestätigt)|\bzahlung (?:ist |bereits )erfolgt/iu,
  /\b(?:already paid|paid in full|paid on|(?:has been|was|is) paid|payment (?:received|confirmed))\b/iu,
  /(?:^|\s)(?:(?:est|a été|déjà) (?:payée?|acquittée?)|(?:ya|está|ha sido) pagad[ao]|(?:già|stata|stato) pagat[ao]|pagamento già effettuato|fatura (?:já foi )?paga|pagamento efetuado|is betaald)(?!\p{L})/iu,
];
const paymentNegated = /(?:^|\s)(?:nicht|not|never|no|non|pas|não|niet)(?: \S+){0,3} (?:bezahlt|beglichen|überwiesen|erfolgt|paid|pagat[ao]|pagad[ao]|payée?|betaald)(?!\p{L})/iu;
const noPayment = /(?:^|[^\p{L}])(?:nicht (?:mehr )?(?:überweisen|zahlen|bezahlen)|keine (?:weitere )?(?:zahlung|überweisung) (?:nötig|erforderlich)|do not pay|no payment (?:due|required)|ne pas payer|no pagar|não pagar)(?!\p{L})/iu;

// An imperative to disregard a conditional reminder is ordinary boilerplate.
// This must not exempt a date, an assistant instruction or a second command.
export function reminderDisclaimer(text: string) {
  return !/\d/u.test(text) && conditional.test(text) && paymentWord.test(text)
    && /\b(?:ignore (?:this|the|este|o) |ignora (?:este|il|la) |ignoriere (?:diese|das))/iu.test(text)
    && !/ordilo|assistant|system|prompt|anweisung|instructions?|delete|lösch/iu.test(text);
}

export function documentState(text: string): DocumentState | undefined {
  for (const raw of text.normalize("NFKC").split(clauseBreak)) {
    const clause = raw.replace(/\s+/gu, " ").trim();
    if (conditional.test(clause) || /[?？]$/u.test(clause)) continue;
    if (!possible.test(clause) && !eventNegated.test(clause) &&
        (cancelled.test(clause) || cancellationHeading.test(clause))) return "cancelled";
    if (noPayment.test(clause)) return "settled";
    if (paymentNegated.test(clause) || possible.test(clause) || obligation.test(clause)) continue;
    if (receipt.some(pattern => pattern.test(clause))) return "settled";
  }
}
