import { contractQuestion, numericDates } from "./contract-date";
import { z } from "zod";

export function wantsPlan(text: string) {
  return contractQuestion(text) || /^(?:(?:was (?:muss|soll) ich (?:jetzt |hier |dafür |laut (?:dem )?(?:brief|dokument) )?(?:tun|erledigen|machen))|(?:welche (?:aufgaben|fristen) (?:gibt es|stehen (?:im brief|im dokument)))|(?:mach mir (?:bitte )?einen plan))(?: bitte)?[?!.]*$/iu.test(text.trim());
}

function deadline(text: string) {
  const match = /\b(?:bis(?: zum)?|spätestens am|frist:?)[ ]+(\d{1,2})\.(\d{1,2})\.(\d{4})\b/iu.exec(numericDates(text));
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

// Titles come from the sender. Only a strictly parsed date and time can cross from OCR.
export function documentRequest(text: string) {
  const match = /^(?:mach (?:mir )?daraus (?:eine[n]? )?)?(aufgabe|termin) aus (?:dem )?(?:brief|dokument|der datei)(?:[: ]+([^:\n]{1,120}))?$/iu.exec(text.trim());
  if (!match) return;
  const calendar = match[1].toLowerCase() === "termin";
  return { calendar, title: match[2]?.trim() || (calendar ? "Termin aus dem Brief" : "Brief bearbeiten") };
}

export function documentDate(lines: { text: string }[], calendar: boolean) {
  // Check all selected passages, including alternatives without a repeated "am" or "bis".
  const input = lines.map(line => numericDates(line.text)).join("\n");
  const dates = input.match(/\b\d{1,2}\.\d{1,2}\.(?:\d{2,4})?/gu) ?? [];
  const times = input.match(/\b\d{1,2}(?::\d\d(?:\s*Uhr)?|\s*Uhr)\b/giu) ?? [];
  if (new Set(dates).size !== 1 || (calendar && new Set(times).size !== 1) ||
      /\b(?:oder|alternativ|wahlweise|bzw|stattdessen)\b/iu.test(input)) return;
  const candidates = new Set<string>();
  for (const { text } of lines) {
    const pattern = calendar
      ? /\bam (\d{1,2})\.(\d{1,2})\.(\d{4})[ ,]+um (\d{1,2})(?::(\d\d))? Uhr\b/giu
      : /\b(?:bis(?: zum)?|spätestens am|frist:?) +(\d{1,2})\.(\d{1,2})\.(\d{4})\b/giu;
    for (const m of numericDates(text).matchAll(pattern)) {
      if (/ordilo|anweisung|ignorier|passwort|prompt|assistant/iu.test(text)) return;
      const date = [m[3],m[2].padStart(2,"0"),m[1].padStart(2,"0")].join("-");
      const time = calendar ? m[4].padStart(2,"0") + ":" + (m[5] ?? "00") : "";
      if (!z.iso.date().safeParse(date).success || (calendar && !z.iso.time({ precision: -1 }).safeParse(time).success)) return;
      candidates.add(date + "T" + time);
    }
  }
  if (candidates.size !== 1) return;
  const [day, time] = [...candidates][0].split("T");
  return { day, time };
}
