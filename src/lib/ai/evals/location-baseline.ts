// Frozen historical matcher for scoring only.
const placement = /^(?:wir bewahren (?:die |das |den )?[\p{L}-]+ (?:immer |jetzt |dauerhaft )?|für (?:die |das |den )?[\p{L}-]+ haben wir (?:jetzt )?einen festen platz |(?:unser fester platz|bei uns ist der aufbewahrungsort) für (?:die |das |den )?[\p{L}-]+ (?:ist )?|falls du mal suchst, [\p{L}-]+ findest du )(?:im|in der|in dem|auf dem|auf der|unter dem|hinter dem) [\p{L}-]+(?: [\p{L}-]+){0,2}(?: auf)?[.!]?$/iu;

function collectivePlacement(text: string) {
  const clean = text.trim();
  return placement.test(clean) && !/\b(?:nicht|kein\w*|nur|mein\w*|privat\w*|vielleicht|oder|aber|doch|ohne)\b/iu.test(clean)
    && (!/^wir bewahren /iu.test(clean) || / auf[.!]?$/iu.test(clean));
}

// Matches the historical German stress-test corpus only. Never used for routing.
export function reportedFact(text:string) {
  const clean=text.trim();
  return collectivePlacement(clean) ||
    /^(?:die|das|der) [\p{L}-]+ (?:liegen|liegt|hängen|hängt|stehen|steht) (?:im|in der|auf dem|auf der) [\p{L}-]+[.!]?$/iu.test(clean) ||
    /^[\p{Lu}][\p{L}-]+ (?:geht|hat) (?:montags|dienstags|mittwochs|donnerstags|freitags|samstags|sonntags) um (?:[01]?\d|2[0-3])(?::[0-5]\d)? Uhr (?:zum |zur )?[\p{L}-]+[.!]?$/u.test(clean);
}
