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
