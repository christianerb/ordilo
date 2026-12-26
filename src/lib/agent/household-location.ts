// Route only unambiguous placement statements. The household classifier still checks
// sensitivity, durability, corrections and evidence before anything can be written.
const placement = /^(?:wir bewahren (?:die |das |den )?[\p{L}-]+ (?:immer |jetzt |dauerhaft )?|für (?:die |das |den )?[\p{L}-]+ haben wir (?:jetzt )?einen festen platz |(?:unser fester platz|bei uns ist der aufbewahrungsort) für (?:die |das |den )?[\p{L}-]+ (?:ist )?|falls du mal suchst, [\p{L}-]+ findest du )(?:im|in der|in dem|auf dem|auf der|unter dem|hinter dem) [\p{L}-]+(?: [\p{L}-]+){0,2}(?: auf)?[.!]?$/iu;

export function collectivePlacement(text: string) {
  const clean = text.trim();
  return placement.test(clean) && !/\b(?:nicht|kein\w*|nur|mein\w*|privat\w*|vielleicht|oder|aber|doch|ohne)\b/iu.test(clean)
    && (!/^wir bewahren /iu.test(clean) || / auf[.!]?$/iu.test(clean));
}

// Only literal one-object questions. Ambiguous, personal and public queries keep the normal route.
export function locationAnchor(text:string) {
  const search = /^ich (?:brauche?|suche|vermisse) (?:das |den |die |meine? |unsere? )?([\p{L}-]{4,60})[,.!]? wo (?:muss|soll|kann) ich (?:gucken|schauen|nachsehen|nachschauen|suchen)[?!.]*$/iu.exec(text.trim());
  if (search) return search[1];
  const stored = /^wo (?:haben wir|habe ich) (?:das |den |die )?([\p{L}-]{4,60}) (?:verstaut|aufbewahrt|abgelegt|hingelegt|untergebracht)[.!?]*$/iu.exec(text.trim());
  if (stored) return stored[1];
  return /^(?:wo (?:finde?|fnde) ich (?:nochmal )?|wo ist |wo sind |sag mir bitte kurz den ablageort für |wo muss ich nach )(?:das |die |den |unsere? )?([\p{L}-]{4,60})(?: bei uns| suchen)?[.!?]*$/iu.exec(text.trim())?.[1];
}

// A model can mistake a statement for a lookup. Acknowledge receipt without
// promising persistence: consent checks and the learning write happen separately.
export function reportedFact(text:string) {
  const clean=text.trim();
  return collectivePlacement(clean) ||
    /^(?:die|das|der) [\p{L}-]+ (?:liegen|liegt|hängen|hängt|stehen|steht) (?:im|in der|auf dem|auf der) [\p{L}-]+[.!]?$/iu.test(clean) ||
    /^[\p{Lu}][\p{L}-]+ (?:geht|hat) (?:montags|dienstags|mittwochs|donnerstags|freitags|samstags|sonntags) um (?:[01]?\d|2[0-3])(?::[0-5]\d)? Uhr (?:zum |zur )?[\p{L}-]+[.!]?$/u.test(clean);
}
