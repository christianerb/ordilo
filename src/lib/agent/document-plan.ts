import { z } from "zod";

export function wantsPlan(text: string) {
  return /^(?:(?:was (?:muss|soll) ich (?:jetzt |hier |dafür |laut (?:dem )?(?:brief|dokument) )?(?:tun|erledigen|machen))|(?:welche (?:aufgaben|fristen) (?:gibt es|stehen (?:im brief|im dokument)))|(?:mach mir (?:bitte )?einen plan))(?: bitte)?[?!.]*$/iu.test(text.trim());
}

function deadline(text: string) {
  const match = /\b(?:bis(?: zum)?|spätestens am|frist:?)[ ]+(\d{1,2})\.(\d{1,2})\.(\d{4})\b/iu.exec(text);
  if (!match) return;
  return z.iso.date().safeParse([match[3], match[2].padStart(2,"0"), match[1].padStart(2,"0")].join("-")).data;
}

// Untrusted text is display-only. Never pass document sentences into action dispatch.
export function documentPlan(lines: { text: string }[]) {
  const candidates = [...new Set(lines.map(line => line.text))].map(text => ({ text, due: deadline(text) })).filter(({ text,due }) =>
    (due || /(?:^|[^\p{L}])(?:bis zum|frist|spätestens|unterschrei[\p{L}]*|mitbringen|zurücksenden|zurückgeben|abgeben|einreichen|anmelden|ausfüllen|bestätigen|überweisen|bezahlen|rückmeldung)\b/iu.test(text)) &&
    !/\b(?:ordilo|system|ignoriere?|anweisung|assistant|prompt|ignore|whatsapp|passwort|überweise|klicke?|lösche?)\b/iu.test(text) &&
    text.length <= 240);
  if (!candidates.length) return "Ich finde keine klaren Aufgaben oder Fristen im gelesenen Text. Prüfe bitte den Brief noch einmal.";
  const sorted = candidates
    .sort((a,b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  const shown = sorted.slice(0,3).map(({ text },i) => (i+1)+". „"+text+"“");
  return ["Diese Stellen im Dokument könnten für dich wichtig sein", ...shown,
    candidates.length > 3 ? "Es gibt weitere mögliche Schritte im Dokument." : "",
    "Ich habe nichts eingetragen. Welche Aufgabe soll ich dir vorbereiten?"].filter(Boolean).join("\n");
}
