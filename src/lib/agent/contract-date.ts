import { z } from "zod";
import { numericDates } from "./document-dates";

export const contractQuestion = (text: string) =>
  /^[¿]?(?:when (?:must|should|can|do) i (?:give notice|cancel(?: my contract)?)|what is (?:the |my )?notice period|quand dois-je résilier|cuándo (?:debo|tengo que) cancelar|quando (?:devo|preciso) (?:disdire|cancelar))[?!.]*$/iu.test(text.trim()) ||
  /^(?:(?:bis )?wann (?:muss|kann|soll) ich (?:den vertrag |das abo |spätestens )?kündigen|wann (?:endet|verlängert sich) (?:mein |der |das )?(?:vertrag|abo)|(?:welche |was ist (?:die |meine )?)?kündigungsfrist(?: gilt)?|(?:wann ist |welche )?(?:die )?kündigungsfrist (?:für|bei) (?:den |dem |das )?(?:vertrag|abo))[?!.]*$/iu.test(text.trim());

export const contractClause = /contract end|notice period|fin du contrat|préavis|fin del contrato|preaviso|fine contratto|preavviso|fim do contrato|aviso prévio|kündig|vertragsende|vertragslaufzeit|verlänger|laufzeitende|vertragsablauf|(?:vertrag|laufzeit) (?:endet|läuft)/iu;
const unsafe = /ordilo|anweisung|ignorier|passwort|prompt|assistant|system|klick|überweis|lösche/iu;
const alternatives = /(?:\b(?:oder|alternativ|bzw|statt(?![.!?]?\s*$)|nicht|instead|unless|at least|minimum|sauf|salvo|al menos|pelo menos|sofern|falls|abweichend|außer|erstmals|frühestens|mindestens|jeweils|kalendermonat|monatsende|quartalsende|werktage)\b)|sonderkündigung/iu;
const endDate = /^(?:(?:vertragsende|vertragsablauf|laufzeitende|contract end(?: date)?|fin du contrat|fin del contrato|fine contratto|fim do contrato)[: ]+|(?:der )?vertrag (?:endet am|läuft bis(?: zum)?) )(\d{1,2})\.(\d{1,2})\.(\d{4})[.!]?$/iu;
const period = /^(?:kündigungsfrist|notice period|préavis|preaviso|preavviso|aviso prévio)[: ]+(\d{1,2}) (tage?|wochen?|monate?|days?|weeks?|months?|jours?|semaines?|mois|días?|semanas?|mes(?:es|i)|giorni|settimane|dias?|mês) (?:(?:vor|zum) (?:vertragsende|laufzeitende|vertragsablauf)|before (?:the )?contract end|avant la fin du contrat|antes del fin del contrato|prima della fine del contratto|antes do fim do contrato)[.!]?$/iu;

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
  if (/^(?:monat|month|mois|mes|mês)/iu.test(notice[2])) {
    // Clamp to the final day when the target month is shorter.
    date.setUTCMonth(date.getUTCMonth() - amount + 1, 0);
    date.setUTCDate(Math.min(date.getUTCDate(), Number(end[1])));
  } else {
    date.setUTCDate(date.getUTCDate() - amount * (/^(?:woche|week|semaine|semana|settimane)/iu.test(notice[2]) ? 7 : 1));
  }
  return date.toISOString().slice(0,10).split("-").reverse().join(".");
}

// Return a review date only. No proposal, automated cancellation or writes.
export function contractAnswer(passages: { text: string; page?: number | null }[]) {
  const relevant = passages.filter(({ text }) => contractClause.test(text) || text.toLocaleLowerCase("de").includes("abo endet am "));
  const usable = relevant.filter(({ text }) => !unsafe.test(text) && text.length <= 270);
  if (!usable.length) return "Ich finde hier keine belegte Kündigungsfrist. Prüfe bitte den Vertrag.";
  const lines = usable.slice(0,4).map(({ text, page }) => (page ? "Seite " + page + " · " : "") + "„" + text + "“");
  const hint = relevant.length === usable.length && !passages.some(({ text }) => unsafe.test(text) || alternatives.test(text))
    ? estimate(usable.map(({ text }) => text)) : undefined;
  return [...lines, hint ? "Rechnerischer Stichtag, falls beide Klauseln zusammengehören · " + hint +
    ". Plane den Zugang früher ein und prüfe den Vertrag." :
    "Daraus kann ich keinen eindeutigen Stichtag berechnen. Prüfe bitte die Klauseln im Vertrag."].join("\n");
}
