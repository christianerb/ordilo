// Display-only suggestions. Import creates personal checklist items, never external actions.
const plans = [
  ["Umzug", [
    "Umzugstermin und Budget abstimmen",
    "Kündigungsfrist und Übergabe im Mietvertrag prüfen",
    "Angebote für den Transport einholen",
    "Strom, Internet und Nachsendung klären",
    "Betreuung und Schulweg für die Kinder planen",
    "Ummeldung und Adressänderungen vorbereiten",
    "Zählerstände und Schlüsselübergabe dokumentieren",
  ]],
  ["Urlaub", [
    "Ferien, freie Tage und Budget abgleichen",
    "Einreisebestimmungen und Ausweise für alle prüfen",
    "Anreise und Unterkunft abstimmen",
    "Versicherungsschutz und Reiseapotheke prüfen",
    "Buchungsunterlagen zusammenstellen",
    "Packliste und Betreuung zu Hause klären",
  ]],
  ["Einschulung", [
    "Anmeldefrist und benötigte Unterlagen bei der Schule prüfen",
    "Untersuchung und wichtige Termine klären",
    "Nachmittagsbetreuung und Mittagessen organisieren",
    "Materialliste mit der Schule abgleichen",
    "Schulweg gemeinsam üben",
    "Ersten Schultag mit der Familie planen",
  ]],
  ["Kitaplatz", [
    "Betreuungsbeginn und Betreuungszeiten festlegen",
    "Örtliches Anmeldeverfahren und Fristen prüfen",
    "Passende Einrichtungen und Besichtigungstermine sammeln",
    "Anmeldungen und Eingangsbestätigungen prüfen",
    "Rückmeldungen vergleichen und Platz bestätigen",
    "Eingewöhnung mit der Arbeit abstimmen",
  ]],
  ["Kindergeburtstag", [
    "Termin, Budget und Gäste festlegen",
    "Ort und Alternative bei Regen klären",
    "Einladungen mit Rückmeldetermin vorbereiten",
    "Allergien und Abholzeiten erfragen",
    "Essen, Spiele und Einkauf planen",
  ]],
  ["Geburt", [
    "Termine und Begleitung für die Geburt abstimmen",
    "Betreuung für Geschwister organisieren",
    "Unterlagen für die Geburtsurkunde sammeln",
    "Elternzeit, Elterngeld und Kindergeld prüfen",
    "Krankenversicherung und Kinderarzt klären",
    "Unterstützung für die ersten Wochen planen",
  ]],
  ["Erstattung", [
    "Beleg und ursprünglichen Zahlungstermin heraussuchen",
    "Ansprechpartner und Bedingungen prüfen",
    "Antrag mit Beleg vorbereiten",
    "Eingangsbestätigung und Rückmeldefrist prüfen",
    "Geldeingang abgleichen",
  ]],
  ["Probetraining", [
    "Alter, Trainingsort und passende Zeiten klären",
    "Freie Plätze und Kosten beim Verein erfragen",
    "Probetraining und Anfahrt abstimmen",
    "Ausrüstung und Abholung organisieren",
    "Nach dem Training gemeinsam entscheiden",
  ]],
] as const;

export const templateHelp = "Verfügbare Vorlagen: " + plans.map(([name]) => name).join(", ") +
  ". Für eine Vorschau schreib z. B. „Ziel 1 Vorlage Umzug“.";

export function goalTemplate(name: string) {
  return plans.find(([title]) => title.toLowerCase() === name.trim().toLowerCase());
}
