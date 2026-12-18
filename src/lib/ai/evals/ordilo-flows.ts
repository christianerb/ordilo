// Fixed labels describe synthetic inputs and the observable outcome checked by the signed test.
export const flows = {
  "Aufgaben anlegen": [
    "TÜV anlegen und bestätigen → genau ein Eintrag",
    "Zwei Aufgaben → nur eine bestätigen",
    "Paket zweimal korrigieren → alter Button verfällt",
  ],
  "Lesen und ändern": [
    "Offene Aufgaben → aktuelles Fälligkeitsdatum",
    "Die zweite auf Freitag → Vorschlag ohne Änderung",
    "Fremder Bezug → Zuordnung erfragen",
  ],
  "Familienwissen": [
    "Wann hat Hanna Schwimmen? → Wochentag und Zeit",
    "Routine ändern → neuer Zeitpunkt",
    "Routine vergessen → kein alter Treffer",
  ],
  "Datei senden": [
    "Dokument mit Ablagewunsch → kein Download vor Zustimmung",
    "Ablage bestätigen → Dokument im Posteingang",
    "Bestätigung wiederholen → kein zweiter Download",
  ],
  "Dokumente befragen": [
    "Suche nach Elternabend → Textstelle aus Seite",
    "Was muss ich laut dem Brief tun? → Frist ohne Aktion",
    "Während der Analyse fragen → einmalige Antwort nach Abschluss",
  ],
  "Recherche": [
    "Ferien ohne Ort → Bundesland klären",
    "Hintergrundrecherche ohne Beleg → kein Kalendereintrag",
    "Preise und Fährzeiten → getrennte Ergebnisse ohne ungeprüfte Behauptung",
  ],
  "Erinnerungen": [
    "Koffer packen → nach Bestätigung aktiv",
    "Dreimal Wasser trinken → Serie bestätigen",
    "Serie über Zeitfenster → Grenze erklären",
  ],
  "Kalender": [
    "Zahnarzt eintragen → Bestätigung",
    "Zahnarzt verschieben → Dauer erhalten",
    "Ferien doppelt bestätigen → genau ein Zeitraum",
  ],
  "Sprache": [
    "Abholen um 15 Uhr → Aufgabenvorschlag",
    "Erinnere mich in einer Stunde → Erinnerungsbutton",
    "Doppelte Audionachricht zum Brief → einmal transkribieren",
  ],
  "Proaktive Hinweise": [
    "Morgenbriefing in 20 Minuten → einmaliger Vorschlag",
    "Ferien planen → belegten Tag nennen",
    "Aufgabe vor Versand ändern → nur aktuellen Stand zeigen",
  ],
} as const;

export function flowTracker() {
  const done = new Set<string>();
  return {
    passed(group: keyof typeof flows, level: 1 | 2 | 3) {
      const id = group + level;
      if (done.has(id)) throw Error("Duplicate checkpoint " + id);
      done.add(id);
    },
    complete: () => done.size === Object.values(flows).flat().length,
    summary() {
      const lines = ["### Ordilo · signierte Abläufe", "✓ geprüft · — nicht abgeschlossen. Externe Dienste simuliert.",
        "", "| Bereich | Einfach | Mittel | Schwer |", "|---|---|---|---|"];
      for (const [group, cases] of Object.entries(flows)) {
        const cells = cases.map((label,i) => (done.has(group + (i+1)) ? "✓ " : "— ") + label);
        lines.push("| " + [group,...cells].join(" | ") + " |");
      }
      return lines.join("\n") + "\n";
    },
  };
}
