// Rank already authorized records locally. Scores never grant access or identify a person.
const stop = new Set("der die das den dem des ein eine einer einen einem und oder aber wir ihr sie ich mit für von bei aus zum auf wie wer was wann wo ist sind hat haben noch bitte mein meine unser unsere mir mich sich jetzt kann kannst weißt liegt finde".split(" "));

function tokens(text: string) {
  return [...new Set(text.normalize("NFC").toLocaleLowerCase("de").match(/[\p{L}\p{N}]+/gu) ?? [])]
    .filter(word => word.length >= 2 && !stop.has(word));
}

export function rankMemory(values: readonly string[], query: string) {
  const terms = tokens(query).slice(0, 40);
  return values.map((value, index) => {
    const words = tokens(value);
    const score = terms.reduce((sum, term) => {
      if (words.includes(term)) return sum + Math.min(term.length,12) + 4;
      const related = term.length >= 5 && words.some(word => word.length >= 5 &&
        (word.endsWith(term) || term.endsWith(word) ||
          (Math.abs(word.length-term.length) <= 2 && word.slice(0,-1) === term.slice(0,-1))));
      return sum + (related ? 4 : 0);
    }, 0);
    return { value, index, score };
  }).sort((a,b) => b.score - a.score || a.index - b.index);
}

// Give dietary constraints priority when planning, even without an ingredient in the question.
export function planningPriority(query:string, value:string, kind?:string) {
  if (/\b(?:kochen|kochideen?|abendessen|mittagessen|essen|frühstück|speiseplan|essensplan|rezepte?|einkaufen|einkaufsliste|pausenbrot|brotdose|menü|dinner|lunch|cook)\b/iu.test(query)) {
    if (kind && kind !== "preference") return 0;
    if (/\b(?:isst|essen|mag|liebt|trinkt|vegetarisch|vegan|kein\w*|ohne|nicht)\b/iu.test(value))
      return /\b(?:kein\w*|ohne|nicht|vegan|vegetarisch)\b/iu.test(value) ? 80 : 35;
    return kind==="preference" ? 15 : 0;
  }
  if (/\b(?:geschenk\w*|schenken|freizeit|unternehmen|ausflug|beschäftigen)\b/iu.test(query))
    return kind==="hobby" || kind==="preference" ? 25 : 0;
  return 0;
}

// Bridge regional names and common purpose descriptions even if expansion times out.
const householdTerms = [
  [/\b(?:kuchenhaube|tortenhaube|tortenglocke|speisehaube)\b|(?:kuchen|torte).{0,45}(?:abdeck|fliegen|schütz)/iu,"Tortenglocke Kuchenhaube Tortenhaube Speisehaube"],
  [/\b(?:fahrradpumpe|luftpumpe|radpumpe)\b|(?:reifen|fahrrad).{0,32}(?:luft|aufpump)|luft.{0,32}reifen/iu,"Fahrradpumpe Luftpumpe Radpumpe"],
  [/\b(?:brotdosen?|brotbox|vesperdose|jausebox|lunchbox)\b/iu,"Brotdose Brotdosen Brotbox Vesperdose Jausebox Lunchbox"],
  [/\b(?:geldbörse|geldbeutel|portemonnaie|brieftasche)\b/iu,"Geldbörse Geldbeutel Portemonnaie Brieftasche"],
  [/\b(?:turnbeutel|sportbeutel|gymbag|sporttasche)\b/iu,"Turnbeutel Sportbeutel Gymbag Sporttasche"],
  [/\b(?:schulranzen|ranzen|schultasche|schulrucksack)\b/iu,"Schulranzen Ranzen Schultasche Schulrucksack"],
] as const;

export function localAlternatives(query:string) {
  return householdTerms.flatMap(([match,terms])=>match.test(query)?[terms]:[]);
}
