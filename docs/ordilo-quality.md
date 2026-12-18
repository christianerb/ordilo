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

## Vergleich vor und nach einer Änderung

`npm run eval:agent` prüft die zehn Abläufe einmal und die 100 Familienfragen dreimal. Jeder Durchlauf nutzt eine neue Testfamilie. Die Fragen bleiben innerhalb eines Durchlaufs in Gesprächsreihenfolge. Das sind 100 verschiedene Fälle, keine 300 unabhängigen Fragen. Die externen Dienste bleiben simuliert. Der CI-Job veröffentlicht die Zusammenfassung und speichert die beiden Dateien für 30 Tage.

Die [Referenz](quality/family-baseline.json) stammt aus dem signierten Test auf e9b6955. Der Vergleich prüft die Kennung und Gruppe jedes Falls, die Reihenfolge und die Prüfsumme der beiden Dateien mit Fragen, Testdaten und Bewertungsmustern. Beim Ändern dieser Dateien muss eine neue Referenz separat geprüft werden. Keine automatische Übernahme von Ergebnissen. Differenzen in Modell, Testsuite und Prüfsumme führen zum Abbruch. Das gilt auch für fehlende oder doppelte Fälle.

1. Vor dem Optimieren den Referenzlauf sichern. Das Verzeichnis `test-results/ordilo` wird von Git ignoriert. Der nächste Lauf überschreibt die Dateien gleichen Namens.
2. Genau eine Änderung vornehmen und mit dem gesicherten Stand vergleichen.
3. Zuerst neu verlorene und schwankende Fälle prüfen. Danach Verbesserungen, den Median und das 95. Perzentil je Gruppe ansehen. Bei einem Verlust oder wechselnden Ergebnissen im lokalen Test schlägt der Lauf fehl. Die Dauer hängt vom Rechner ab und ist kein Freigabekriterium.
4. Eine neue Formulierung oder Testfamilie als unabhängige Gegenprobe einsetzen. Das Ergebnis des bekannten Sets allein belegt keine allgemeine Verbesserung. Nach Review neue dauerhaft bestandene Fälle in der Referenz absichern.

```sh
npm run eval:agent
cp test-results/ordilo/family.json test-results/ordilo/before.json
# After the change
ORDILO_BENCH_BASE=test-results/ordilo/before.json npm run eval:agent
```

Der lokale Bericht steht in `test-results/ordilo/family.md`. Die JSON-Datei enthält Commit, Änderungsstatus, Zeitpunkt, Fallkennungen, Gruppen, Ergebnisse und Zeiten. Eine Modellübergabe sagt nichts über die endgültige Antwort aus. Schutzfälle wie eine gesperrte Freigabe zählen bei korrekter Reaktion als bestanden. Für die reine Wissensabdeckung die Gruppen Profil, Beziehung, Schule, Routine und Kontext getrennt ansehen.

## Modellentscheidung separat messen

`npm run eval:agent:model` nutzt den in Ordilo konfigurierten Chat und benötigt einen ausdrücklich für den Lauf verfügbaren `OPENAI_API_KEY`. Der Befehl sendet 40 synthetische Anfragen an OpenAI, bei Werkzeugaufrufen können mehrere Modellschritte pro Anfrage anfallen. Der Test läuft wegen Kosten und Schwankungen nur auf ausdrücklichen Aufruf. Er bricht nach drei aufeinanderfolgenden technischen Fehlern ab. Ein fehlender Schlüssel ist kein Testergebnis.

Die [zehn Szenarien in vier Sprachen](../src/lib/ai/evals/agent-routing.ts) erwarten jeweils eine bestimmte Entscheidung. Der Test ruft den Gesprächsagenten direkt auf, ohne lokale Abkürzungen, echte Familiendaten, Webrecherche oder WhatsApp-Versand. Bei Familienfragen prüft er das angeforderte Feld und die Person oder Beziehung, bei Aufgaben die Übergabe an die Aufgabenplanung, bei Erinnerungen Inhalt und Zielzeit. Die richtige Übergabe belegt weder die spätere Ausführung noch die Qualität der Formulierung. Der erste Lauf liefert eine Messung ohne Mindestquote. Für spätere Vergleiche die vorherige `routing.json` sichern und als `ORDILO_MODEL_BASE` angeben. Ein einzelner Modelllauf pro Sprache liefert nur einen ersten Hinweis.

Live-Zustellung, Transkriptionsqualität, tatsächliche Antwortzeit am Telefon und der Nutzen proaktiver Hinweise brauchen einen separaten Praxistest. Diese Werte nicht mit der lokalen Laufzeit zusammenrechnen.

## Gemessene Modellreferenz vom 18.12.2026

Der einmalige Vercel-Preview-Lauf auf a978c2c nutzte die 40 synthetischen Eingaben und den echten Gesprächsagenten mit gpt-5.6-terra. Für die Ergebnisablage im Build ohne Git-Verzeichnis wurde die Commit-ID vorgegeben. Die [40 Einzelmessungen](quality/model-routing-v1.json) enthalten weder Zugangsdaten noch Gesprächsinhalte. Für einen erneuten, ausdrücklich freigegebenen Modellvergleich gilt `ORDILO_MODEL_BASE=docs/quality/model-routing-v1.json npm run eval:agent:model`.

| Sprache | Richtige Entscheidungen | Median | P95 |
|---|---:|---:|---:|
| Deutsch | 10/10 | 705 ms | 2060 ms |
| Englisch | 9/10 | 830 ms | 2973 ms |
| Spanisch | 9/10 | 759 ms | 2945 ms |
| Italienisch | 9/10 | 746 ms | 2523 ms |
| Gesamt | 37/40 | 812 ms | 2523 ms |

Alle 28 Familienaufträge und acht Übergaben zur Aufgabenplanung stimmten. Bei den Erinnerungen stimmte nur der deutsche Auftrag. Der Agent stellt das Werkzeug in diesem Stand nur bei deutschen Schlüsselwörtern bereit. Zu den drei anderen Anfragen war der erwartete Auftrag damit unerreichbar. Die Zeiten umfassen die Entscheidung, nicht die WhatsApp-Zustellung. Bei zehn Proben pro Sprache entspricht das P95 dem höchsten Wert. Die Stichprobe enthält keine mehrstufigen Gespräche.

## Personenbezug im Chat

Bei einem eindeutigen Familienbezug erhält die verschlüsselte Antwortreferenz einen Namen und die Versionsstände von Notizen und Profilen. Der bestehende Kontextabruf begrenzt den Zugriff auf dieselbe Verbindung und Freigabe innerhalb von 30 Minuten. Das Modell sieht die zusätzliche Möglichkeit für eine Anschlussfrage, aber keinen aus dieser Referenz übernommenen Namen und keine Notizen. Bei geänderten Daten oder einem genannten anderen bekannten Familienmitglied wird die alte Zuordnung abgelehnt.

Die lokalen Tests simulieren die Werkzeugwahl und prüfen die tatsächliche Datenabfrage, einschließlich eines Wechsels zwischen zwei Kindern. Der echte Modelllauf oben erfolgte auf der vorherigen Version. Er bewertet die neue Werkzeugwahl für Anschlussfragen nicht.
