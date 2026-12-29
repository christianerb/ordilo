import { collectivePlacement } from "../../agent/household-location.ts";

// Matches the historical German stress-test corpus only. Never used for routing.
export function reportedFact(text:string) {
  const clean=text.trim();
  return collectivePlacement(clean) ||
    /^(?:die|das|der) [\p{L}-]+ (?:liegen|liegt|hängen|hängt|stehen|steht) (?:im|in der|auf dem|auf der) [\p{L}-]+[.!]?$/iu.test(clean) ||
    /^[\p{Lu}][\p{L}-]+ (?:geht|hat) (?:montags|dienstags|mittwochs|donnerstags|freitags|samstags|sonntags) um (?:[01]?\d|2[0-3])(?::[0-5]\d)? Uhr (?:zum |zur )?[\p{L}-]+[.!]?$/u.test(clean);
}
