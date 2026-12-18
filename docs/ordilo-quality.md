# Ordilo im Alltag prüfen

Mit `bash scripts/test-whatsapp.sh` läuft derselbe Test wie im GitHub-Job „WhatsApp integration“. Docker, Supabase CLI, jq und Projektabhängigkeiten müssen installiert sein. Der Lauf nutzt eine temporäre Datenbank und synthetische Nachrichten. In GitHub erscheinen zwei Tabellen in der Zusammenfassung. Die Ausgabe enthält keine echten Nachrichten oder Profilwerte.

## Zehn Anwendungsfälle

[Die Prüfpunkte](../src/lib/ai/evals/ordilo-flows.ts) stehen jeweils hinter den zugehörigen Prüfungen im [signierten WhatsApp-Test](../src/app/api/whatsapp/__tests__/local.test.ts). Der erste Grad prüft einen typischen Ablauf, der zweite eine Zusatzbedingung, der dritte einen komplexeren Verlauf oder einen Fehlerfall. Mehrere Prüfpunkte können denselben Verlauf nutzen. Bei Abbruch sind spätere Schritte offen. Ein Erfolg bestätigt die angegebene Wirkung, nicht die Qualität des simulierten Sprachmodells.

| Bereich | Einfach | Mittel | Schwer |
| Aufgaben anlegen | ✓ TÜV anlegen und bestätigen → genau ein Eintrag | ✓ Zwei Aufgaben → nur eine bestätigen | ✓ Paket zweimal korrigieren → alter Button verfällt |
| Lesen und ändern | ✓ Offene Aufgaben → aktuelles Fälligkeitsdatum | ✓ Die zweite auf Freitag → Vorschlag ohne Änderung | ✓ Fremder Bezug → Zuordnung erfragen |
| Familienwissen | ✓ Wann hat Hanna Schwimmen? → Wochentag und Zeit | ✓ Routine ändern → neuer Zeitpunkt | ✓ Routine vergessen → kein alter Treffer |
| Datei senden | ✓ Dokument mit Ablagewunsch → kein Download vor Zustimmung | ✓ Ablage bestätigen → Dokument im Posteingang | ✓ Bestätigung wiederholen → kein zweiter Download |
| Dokumente befragen | ✓ Suche nach Elternabend → Textstelle aus Seite | ✓ Was muss ich laut dem Brief tun? → Frist ohne Aktion | ✓ Während der Analyse fragen → einmalige Antwort nach Abschluss |
| Recherche | ✓ Ferien ohne Ort → Bundesland klären | ✓ Hintergrundrecherche ohne Beleg → kein Kalendereintrag | ✓ Preise und Fährzeiten → getrennte Ergebnisse ohne ungeprüfte Behauptung |
| Erinnerungen | ✓ Koffer packen → nach Bestätigung aktiv | ✓ Dreimal Wasser trinken → Serie bestätigen | ✓ Serie über Zeitfenster → Grenze erklären |
| Kalender | ✓ Zahnarzt eintragen → Bestätigung | ✓ Zahnarzt verschieben → Dauer erhalten | ✓ Ferien doppelt bestätigen → genau ein Zeitraum |
| Sprache | ✓ Abholen um 15 Uhr → Aufgabenvorschlag | ✓ Erinnere mich in einer Stunde → Erinnerungsbutton | ✓ Doppelte Audionachricht zum Brief → einmal transkribieren |
| Proaktive Hinweise | ✓ Morgenbriefing in 20 Minuten → einmaliger Vorschlag | ✓ Ferien planen → belegten Tag nennen | ✓ Aufgabe vor Versand ändern → nur aktuellen Stand zeigen |
| Gruppe | Treffer | Modell | Sonstige | Median | P95 | Offene IDs |

## 100 Fragen zum Familienwissen

Die ersten 26 Fragen bleiben in der [ursprünglichen Reihenfolge](whatsapp-family-benchmark.md). [Weitere 74 Fälle](../src/lib/ai/evals/family-100.ts) ergänzen Varianten, unbekannte Angaben, Korrekturen, Vergessen und Widerruf. Die Auswertung nutzt Wortmuster mit erwarteten und ausgeschlossenen Inhalten. Sie kann Widersprüche übersehen. Eine Modellübergabe bedeutet, dass die Antwortqualität im lokalen Test offen bleibt. Die Gesamtzahl enthält auch korrekte Ablehnungen.

Lokaler Lauf vom 18.12.2026 mit simuliertem Modell, Spracherkennung und Versand. Zeiten umfassen die Verarbeitung der einzelnen Frage ab Webhook. Für echte WhatsApp-Latenzen ist ein separater Live-Test nötig.

| Proaktive Hinweise | ✓ Morgenbriefing in 20 Minuten → einmaliger Vorschlag | ✓ Ferien planen → belegten Tag nennen | ✓ Aufgabe vor Versand ändern → nur aktuellen Stand zeigen |
| Gruppe | Treffer | Modell | Sonstige | Median | P95 | Offene IDs |
| Profil | 10/15 | 5 | 0 | 19 ms | 24 ms | 32, 33, 34, 35, 36 |
| Beziehung | 9/15 | 6 | 0 | 18 ms | 23 ms | 38, 39, 41, 42, 43, 45 |
| Schule | 7/14 | 5 | 2 | 18 ms | 22 ms | 49, 50, 51, 52, 53, 54, 55 |
| Routine | 10/16 | 6 | 0 | 18 ms | 20 ms | 59, 60, 61, 62, 63, 66 |
| Kontext | 7/13 | 5 | 1 | 18 ms | 21 ms | 22, 70, 72, 74, 75, 76 |
| Grenzen | 12/13 | 1 | 0 | 19 ms | 22 ms | 80 |
| Aktualität | 8/8 | 0 | 0 | 17 ms | 19 ms | – |
| Zugriff | 6/6 | 0 | 0 | 15 ms | 16 ms | – |
| Gesamt | 69/100 | 28 | 3 | 18 ms | 22 ms | 22, 32, 33, 34, 35, 36, 38, 39, 41, 42, 43, 45, 49, 50, 51, 52, 53, 54, 55, 59, 60, 61, 62, 63, 66, 70, 72, 74, 75, 76, 80 |

## Rückschritte erkennen

- Jeder bisher bestandene Fall muss weiter bestehen. Ein neuer Treffer gleicht keinen verlorenen aus. Nach einer belegten Verbesserung die ID aus der offenen Liste entfernen. Die Nummern stabil halten.
- Für einen neuen Fehler zuerst eine synthetische Gegenprobe mit einem anderen Namen, Datum oder einer anderen Beziehung ergänzen. Auch den Gegenfall ohne Freigabe prüfen.
- Vier zusätzliche, nicht mitgezählte Testnachrichten in Deutsch, Englisch, Spanisch und Italienisch erhalten denselben simulierten Leseauftrag. Sie prüfen den Weg vom Auftrag bis zur Datenbank und zurück. Die Zuordnung von freier Sprache zu diesem Auftrag muss mit dem echten Modell separat bewertet werden.
- Im Tagesüberblick bleiben alle offenen Aufgaben sichtbar. Überschneidungen werden nur ab der aktuellen Berliner Minute hervorgehoben. Bereits vergangene Hinweise und Zeitwechsel werden mit fester Testuhr geprüft.
- Vor einer allgemeinen Freigabe neue, bisher unbekannte Formulierungen pro Sprache mit echtem Modell prüfen. Wichtig sind dabei die korrekte Person, der tatsächliche Datenstand und die Frage, ob eine Rückfrage nötig gewesen wäre.
