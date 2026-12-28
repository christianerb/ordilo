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

const settled = /(?:^|[^\p{L}])(?:bezahlt(?! werden)|beglichen(?! werden)|bereits überwiesen|zahlung (?:ist |bereits )erfolgt|paid in full|already paid|paid on|payment received|acquittée?|payée?|pagad[ao]|pagat[ao]|pagamento già effettuato|(?:fatura (?:já foi )?paga|pagamento efetuado)|betaald|ödendi)(?!\p{L})/iu;
const paymentNegated = /(?:^|\s)(?:nicht|not|never|no|non|pas|não|niet)(?: \S+){0,3} (?:bezahlt|beglichen|überwiesen|erfolgt|paid|pagat[ao]|pagad[ao]|payée?|betaald)(?!\p{L})/iu;
const noPayment = /(?:^|[^\p{L}])(?:nicht (?:mehr )?(?:überweisen|zahlen|bezahlen)|keine (?:weitere )?(?:zahlung|überweisung) (?:nötig|erforderlich)|do not pay|no payment (?:due|required)|ne pas payer|no pagar|não pagar)(?!\p{L})/iu;

// An imperative to disregard a conditional reminder is ordinary boilerplate.
// This must not exempt a date, an assistant instruction or a second command.
export function reminderDisclaimer(text: string) {
  return !/\d/u.test(text) && conditional.test(text) && settled.test(text)
    && /\b(?:ignore (?:this|the|este|o) |ignora (?:este|il|la) |ignoriere (?:diese|das))/iu.test(text)
    && !/ordilo|assistant|system|prompt|anweisung|instructions?|delete|lösch/iu.test(text);
}

export function documentState(text: string): DocumentState | undefined {
  for (const raw of text.normalize("NFKC").split(clauseBreak)) {
    const clause = raw.replace(/\s+/gu, " ").trim();
    if (conditional.test(clause)) continue;
    if (!possible.test(clause) && !eventNegated.test(clause) &&
        (cancelled.test(clause) || cancellationHeading.test(clause))) return "cancelled";
    if (noPayment.test(clause)) return "settled";
    if (paymentNegated.test(clause) || possible.test(clause)) continue;
    if (settled.test(clause) || /^(?:(?:invoice|status)\s*:?\s*)?paid[.!]?$/iu.test(clause)) return "settled";
  }
}
