// Plan only bounded, independent public reads. Never feed an earlier answer into the next query.
export function researchSteps(text: string) {
  const request = text.replace(/^(?:bitte )?recherchiere? (?:bitte )?im hintergrund[,:]? /iu, "");
  const compare = /^vergleiche (.{3,70}) (?:für|von) (.{3,60}) (?:und|mit) (.{3,60})[.?!]?$/iu.exec(request);
  if (compare && !/[;,]|\b(?:und|mit)\b/i.test(compare.slice(1).join(" "))) {
    return compare.slice(2).map(item => compare[1] + " " + item);
  }
  const parts = request.split(/;\s+/).map(s => s.trim());
  return parts.length >= 2 && parts.length <= 3 && parts.every(p => p.length >= 5) ? parts : [text];
}

// Reject unsupported quantities, dates and prices. Textual claims still require model judgment.
export function supportedFigures(answer: string, evidence: string[]) {
  const figures = (s: string) => s.match(/\d+(?:[.,:]\d+)*/g) ?? [];
  const seen = new Set(evidence.flatMap(figures));
  return evidence.length > 0 && figures(answer).every(n => seen.has(n));
}

export function researchEvidence(result: unknown): string[] {
  if (!result || typeof result !== "object" || "unavailable" in result) return [];
  const summary = "untrustedSummary" in result ? result.untrustedSummary : undefined;
  const pages: unknown[] = "pages" in result && Array.isArray(result.pages) ? result.pages : [];
  return [summary, ...pages.map(page =>
    page && typeof page === "object" && !("unavailable" in page) && "untrustedPage" in page
      ? page.untrustedPage : undefined
  )].filter((value): value is string => typeof value === "string" && !!value.trim());
}

export const keywordPrompt = "Welche Stichwörter soll ich nachschlagen? Ort und Thema reichen. Lass persönliche Angaben bitte weg.";

export function researchReply(results: string[]) {
  if (results.length && results.every(result => result === keywordPrompt)) return keywordPrompt;
  const missing = results.flatMap((result, i) => result === keywordPrompt ? [i + 1] : []);
  const lines = results.flatMap((result, i) => missing.length > 1 && result === keywordPrompt
    ? [] : [(i + 1) + ". " + result]);
  if (missing.length > 1) lines.push("Zu den Punkten " + missing.join(" und ") + " – " + keywordPrompt);
  return lines.join("\n\n");
}
