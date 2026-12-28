import { z } from "zod";

const months = ["januar", "februar", "märz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"];
const written = new RegExp("\\b(\\d{1,2})\\.\\s+(" + months.join("|") + ")(?:\\s+(\\d{4}))?\\b", "giu");

// Preserve incomplete dates for ambiguity detection. Never invent a year.
export const numericDates = (text: string) => text.replace(written, (_, day, name, year) =>
  day + "." + (months.indexOf(name.toLowerCase()) + 1) + "." + (year ?? ""));

export const contractQuestion = (text: string) =>
  /^(?:(?:bis )?wann (?:muss|kann|soll) ich (?:den vertrag |das abo |spätestens )?kündigen|wann (?:endet|verlängert sich) (?:mein |der |das )?(?:vertrag|abo)|(?:welche |was ist (?:die |meine )?)?kündigungsfrist(?: gilt)?|(?:wann ist |welche )?(?:die )?kündigungsfrist (?:für|bei) (?:den |dem |das )?(?:vertrag|abo))[?!.]*$/iu.test(text.trim());

const evidence = /kündig|vertragsende|vertragslaufzeit|verlänger|laufzeitende|vertragsablauf|(?:vertrag|laufzeit) (?:endet|läuft)/iu;
const unsafe = /ordilo|anweisung|ignorier|passwort|prompt|assistant|system|klick|überweis|lösche/iu;
const alternatives = /(?:\b(?:oder|alternativ|bzw|statt|nicht|sofern|falls|abweichend|außer|erstmals|frühestens|mindestens|jeweils|kalendermonat|monatsende|quartalsende|werktage)\b)|sonderkündigung/iu;
const endDate = /^(?:(?:vertragsende|vertragsablauf|laufzeitende)[: ]+|(?:der )?vertrag (?:endet am|läuft bis(?: zum)?) )(\d{1,2})\.(\d{1,2})\.(\d{4})[.!]?$/iu;
const period = /^kündigungsfrist[: ]+(\d{1,2}) (tage?|wochen?|monate?) (?:vor|zum) (?:vertragsende|laufzeitende|vertragsablauf)[.!]?$/iu;

function estimate(lines: string[]) {
  if (lines.length !== 2 || lines.some(line => alternatives.test(line))) return;
  const normalized = lines.map(numericDates);
  const end = normalized.map(line => endDate.exec(line)).find(Boolean);
  const notice = normalized.map(line => period.exec(line)).find(Boolean);
  if (!end || !notice) return;
  const iso = [end[3],end[2].padStart(2,"0"),end[1].padStart(2,"0")].join("-");
  if (!z.iso.date().safeParse(iso).success) return;
  const amount = Number(notice[1]);
  if (amount < 1) return;
  const date = new Date(iso);
  if (/monat/iu.test(notice[2])) {
    // Clamp to the final day when the target month is shorter.
    date.setUTCMonth(date.getUTCMonth() - amount + 1, 0);
    date.setUTCDate(Math.min(date.getUTCDate(), Number(end[1])));
  } else {
    date.setUTCDate(date.getUTCDate() - amount * (/woche/iu.test(notice[2]) ? 7 : 1));
  }
  return date.toISOString().slice(0,10).split("-").reverse().join(".");
}

// Return a review date only. No proposal, automated cancellation or writes.
export function contractAnswer(passages: { text: string; page?: number | null }[]) {
  const relevant = passages.filter(({ text }) => evidence.test(text) || text.toLocaleLowerCase("de").includes("abo endet am "));
  const usable = relevant.filter(({ text }) => !unsafe.test(text) && text.length <= 270);
  if (!usable.length) return "Ich finde hier keine belegte Kündigungsfrist. Prüfe bitte den Vertrag.";
  const lines = usable.slice(0,4).map(({ text, page }) => (page ? "Seite " + page + " · " : "") + "„" + text + "“");
  const hint = relevant.length === usable.length && !passages.some(({ text }) => unsafe.test(text) || alternatives.test(text))
    ? estimate(usable.map(({ text }) => text)) : undefined;
  return [...lines, hint ? "Rechnerischer Stichtag, falls beide Klauseln zusammengehören · " + hint +
    ". Plane den Zugang früher ein und prüfe den Vertrag." :
    "Daraus kann ich keinen eindeutigen Stichtag berechnen. Prüfe bitte die Klauseln im Vertrag."].join("\n");
}
