import "server-only";
import { archiveEnabled } from "./selected-archive";

export function whatsappHelp(input: string, binding: string) {
  const match = /^(?:hilfe|support)(?: (dateien|dokumente|aufträge|gedächtnis|essen|einkauf|familienwoche))?[?!.]?$/iu.exec(input.trim());
  if (!match) return;
  const topic = match[1]?.toLowerCase();
  if (topic === "essen" || topic === "einkauf" || topic === "familienwoche") return [
    "„Familienwoche“ zeigt Termine und Essen. „Plane unser Essen für nächste Woche“ nutzt euren Kalender, wenn er freigegeben ist. Mit „Dienstag sind wir sechs“ oder „Doch lieber Pasta“ passt du Plan und Einkauf an.",
    "„Brot und Milch auf die Liste“ ergänzt den gemeinsamen Einkauf. „Einkaufsliste“ zeigt offene Mengen. Antippen oder „Milch hab ich schon“ hakt ab. Die Änderungen sehen auch die anderen Erwachsenen in eurer Familie.",
    "Antworte auf dein Foto oder PDF mit „Rezept speichern“, „Kassenbon“ oder „Vorrat erkennen“. Falsche Mengen änderst du zum Beispiel mit „Zeile 2 300 g Reis“. „Verwerfen“ beendet den Import.",
    "„Wer kauft was?“ zeigt die Aufteilung. Mit „Ich übernehme Brot“ kannst du Brot nach Bestätigung reservieren. „Einkaufsliste teilen“ erstellt einen Gastlink für 12 Stunden. „Einkaufslink sperren“ schließt alle Gastlinks.",
    "„Stundenplan Mia Montag 8:00–13:15, Sport, mit Turnbeutel“ und „Pausenbrot nächste Woche“ planen Schultage. „Familiencheck“ zeigt offene Fahrten und was bald aufgebraucht werden sollte.",
    "„Kochbuch“ führt durch die Rezepte. „Essensregeln“ zeigt eure Vorgaben. Bei Allergien bitte Zutaten und mögliche Spuren prüfen.",
    "„Vorrat“ und „Ausgaben“ zeigen eure gespeicherten Angaben. „Essensbriefing an“ ergänzt das aktive Morgenbriefing.",
  ].join("\n\n");
  if (topic === "dateien" || topic === "dokumente") return [
    "Schick mir im Einzelchat ein PDF, JPG oder PNG bis 4 MB. Mit deiner KI-Einwilligung lege ich Dateien ohne Text automatisch für eure Familie ab. Steht eine Frage dabei, frage ich vor dem Download nach. „Privat:“ oder „Nicht speichern“ als Bildunterschrift verhindert die Ablage.",
    "Auch Jahre später kannst du fragen „Zeig mir nochmal den Vertrag von 2022“. Oder schreib „Suche in meinen Dateien nach Schulfahrt“. Mit „Die von 2021“ oder „Nächster Treffer“ suchst du weiter.",
    "Du kannst auch die ursprüngliche Datei oder meine Eingangsbestätigung zitieren und zum Beispiel fragen „Bis wann muss ich kündigen?“",
    archiveEnabled(binding) ? "Für freigegebene Familiendokumente aus anderen Quellen schreib „Suche im Archiv nach Schulfahrt“." : "",
    "Schick keine Zugangsdaten. Die Suche braucht die gespeicherte Datei und die passende Freigabe.",
  ].filter(Boolean).join("\n\n");
  if (topic === "aufträge") return [
    "Ich kann mit dir eine private Checkliste für den Sommerurlaub erstellen und dich an offene Punkte erinnern.",
    "Frag „Wie weit bist du mit dem Sommerurlaub?“ oder schreib „Bei Sommerurlaub ist Schritt 1 fertig“. Ich buche nichts.",
    "„Ich warte noch auf die Erstattung“ hilft beim Nachfassen. Für Hinweise im Chat schalte „Morgenbriefing an“ ein. Mit „Morgenbriefing aus“ pausierst du sie.",
    "„Aktionsverlauf“ zeigt die letzten protokollierten Rückmeldungen.",
  ].join("\n\n");
  if (topic === "gedächtnis") return [
    "Mit den passenden Freigaben kann ich mir wichtige Familieninfos aus Text und Sprache merken. Frag „Was hast du dir gemerkt?“ oder „Meine Freigaben“.",
    "„Privat: Geschenk für Samstag“ bleibt als Notiz in diesem Chat. „Meine privaten Notizen“ zeigt sie dir. Mit „Bitte nicht merken“ vor einer Frage fragst du ohne gespeichertes Wissen.",
    "Fotos und PDFs lege ich mit deiner KI-Einwilligung automatisch für die Familie ab. Mit „Hilfe Dateien“ findest du Beispiele.",
  ].join("\n\n");
  return [
    "Schreib oder sprich einfach ganz normal mit mir. Probier „Offene Aufgaben“, „Was steht morgen an?“ oder „Was habe ich vergessen?“",
    "Schick mir ein Foto oder PDF bis 4 MB. Mit deiner KI-Einwilligung lege ich es automatisch für eure Familie ab. Frag später „Zeig mir nochmal den Vertrag von 2022“. „Hilfe Dateien“ zeigt dir mehr.",
    "„Milch ist alle“ bereitet einen Eintrag für eure Einkaufsliste vor. Du bestätigst ihn mit einem Tipp. „Hast du eine Idee fürs Abendessen?“ sucht passende Gerichte.",
    "„Frag Ben, ob er Freitag Mia abholt.“ Mit aktiven Familienhinweisen kann Ben direkt antworten. Sag mir, wenn du solche Hinweise bekommen möchtest.",
    "„Mia ist krank“ bereitet eine Abmeldung für die Kita vor. Du prüfst die E-Mail vor dem Versand. Mit „Stopp“ trennst du WhatsApp. Hilfe bekommst du bei info@ordilo.de.",
  ].join("\n\n");
}
