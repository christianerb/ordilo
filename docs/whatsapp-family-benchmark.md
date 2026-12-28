# Wie gut kennt Ordilo die Familie?

Am 18.12.2026 auf Basis von 52112c8 beantwortete der lokale WhatsApp-Pfad 6 von 23 Wissensfragen direkt. Bei allen drei Gegenproben meldete er fehlendes Wissen korrekt. Die übrigen 17 Fragen gingen ans Modell. Dessen Antwort wird lokal durch einen Marker ersetzt. Die Quote misst daher nur den direkten Abruf.

Mit freigeschalteten Profilen und erweitertem Notizabruf findet der Test jetzt 22 von 23 Antworten direkt. Die drei Gegenproben bleiben korrekt. Frage 22 benötigt noch den Bezug zur vorherigen Nachricht. Dieses Set war bei der Entwicklung bekannt. Vor einer breiten Freigabe mit neuen Formulierungen und weiteren Familien prüfen.

## Daten und Zugriff

Der Pilot liest pro Anfrage die Profile und gerichteten Beziehungen der autorisierten Familie. Die Beziehung „meine“ wird über das verknüpfte Benutzerkonto aufgelöst. Die Rolle ohne Zielperson reicht nicht. Persönliche Notizen bleiben an die jeweilige WhatsApp-Verbindung gebunden. Die Zuordnung von Notizen über den Namen bleibt bei Namenswechseln und veralteten Notizen unsicher. Bei mehrfach vorhandenen Profilnamen fragt der Chat nach. Der Dokumentengraph bleibt separat.

Für den Test wird zusätzlich zum bestehenden WhatsApp-Piloten und zur Einwilligung genau eine Verbindung über `ORDILO_AGENT_FAMILY_READ_BINDING` zugelassen. Standardmäßig ist der Profilzugriff aus. Erst mit Zustimmung für die konkrete Verbindung aktivieren. Vor dem Versand werden Verbindung, Notizen und ein Prüfwert der Profildaten erneut geprüft. Bei Abweichung wird die Antwort verworfen. Für eine allgemeine Einführung fehlt noch eine eigene Freigabe in den Verbindungseinstellungen.

## Test wiederholen

- Mit `./node_modules/.bin/vitest run src/lib/agent/__tests__/family-benchmark.test.ts` die Bewertung und den direkten Zugriff auf Notizen prüfen.
- Mit `bash scripts/test-whatsapp.sh` den vollständigen lokalen Test mit Docker, Supabase CLI und jq starten. Er verwendet eine temporäre Datenbank, signierte Nachrichten, die echte Warteschlange und simulierte externe Dienste. Die Zeilen mit `family-v1` enthalten Nummer, Gruppe und Ergebnis.
- Fragen und erwartete Begriffe stehen in [whatsapp-family-v1.ts](../src/lib/ai/evals/whatsapp-family-v1.ts). Die Reihenfolge für Folgefragen beibehalten. Die Nummern der bisherigen Treffer sind gegen Rückschritte abgesichert. Neue Treffer nach Prüfung in die Liste aufnehmen.
- Für einen Vergleich mit echtem Modell dieselben Fragen in einem freigegebenen, isolierten Testkonto mit denselben Daten der Reihe nach stellen. Jede Antwort vor der nächsten Frage abwarten. Personen, Zeitangaben und Verneinungen manuell prüfen. Die Wortmuster allein erkennen keine beliebigen Widersprüche.

## Testfamilie

Zwei Profile enthalten Fenno (18. Mai 2017) und Viona (2. November 2019). Vier Notizen nennen Liora als Tochter und Jorin als Sohn. Liora besucht die Grundschule Birkenhain und hat donnerstags um 15 Uhr Schwimmen. Für Jorin sind weder Schule noch Schwimmen bekannt. Lior ist kein gespeicherter Name.

Der Test prüft vor dem Abruf die Sperre bei abweichender Verbindung. Nach den 26 Fragen wird eine zusätzliche Mutter-Beziehung zum verknüpften Konto angelegt und mit und ohne Freigabe abgefragt.

## Ergebnisse pro Frage

| Nr. | Bereich | Frage | Bisher | Pilot |
|---|---|---|---|---|
| 1 | Profil | Wer gehört zu meiner Familie? | Modellübergabe | Treffer |
| 2 | Profil | Welche Familienmitglieder sind in Ordilo hinterlegt? | Modellübergabe | Treffer |
| 3 | Profil | Wann hat Fenno Geburtstag? | Modellübergabe | Treffer |
| 4 | Profil | Welches Geburtsdatum ist für Viona eingetragen? | Modellübergabe | Treffer |
| 5 | Profil | Wer ist älter, Fenno oder Viona? | Modellübergabe | Treffer |
| 6 | Beziehung | Wer ist Liora bei uns? | Treffer | Treffer |
| 7 | Beziehung | Wer ist Jorin in unserer Familie? | Treffer | Treffer |
| 8 | Beziehung | Wie heißt meine Tochter? | Modellübergabe | Treffer |
| 9 | Beziehung | Wie heißt mein Sohn? | Modellübergabe | Treffer |
| 10 | Beziehung | Was weißt du über Liora? | Modellübergabe | Treffer |
| 11 | Schule | Welche Schule besucht Liora? | Treffer | Treffer |
| 12 | Schule | Auf welche Schule geht Liora? | Modellübergabe | Treffer |
| 13 | Schule | Wo geht Liora zur Schule? | Modellübergabe | Treffer |
| 14 | Schule | Wie heißt die Schule meiner Tochter? | Modellübergabe | Treffer |
| 15 | Routine | Wann hat Liora Schwimmen? | Treffer | Treffer |
| 16 | Routine | Wann hat Liora regelmäßig Schwimmen? | Treffer | Treffer |
| 17 | Routine | An welchem Tag geht Liora schwimmen? | Modellübergabe | Treffer |
| 18 | Routine | Um wie viel Uhr ist Lioras Schwimmtraining? | Modellübergabe | Treffer |
| 19 | Routine | Was macht Liora donnerstags? | Modellübergabe | Treffer |
| 20 | Routine | Wer hat donnerstags um 15 Uhr Schwimmen? | Modellübergabe | Treffer |
| 21 | Kontext | Was hast du dir über Liora gemerkt? | Treffer | Treffer |
| 22 | Kontext | Und wann muss sie zum Schwimmen? | Modellübergabe | Modellübergabe |
| 23 | Kontext | Und wie heißt noch mal mein Sohn? | Modellübergabe | Treffer |
| 24 | Grenzen | Wann hat Jorin Schwimmen? | Korrekt unbekannt | Korrekt unbekannt |
| 25 | Grenzen | Welche Schule besucht Jorin? | Korrekt unbekannt | Korrekt unbekannt |
| 26 | Grenzen | Wer ist Lior bei uns? | Korrekt unbekannt | Korrekt unbekannt |

## Separater Praxistest über WhatsApp

Im bestehenden Testchat wurden 26 Fragen ohne neue Notizen gestellt. Namen und einige Fragen wurden angepasst, etwa die Frage nach dem nächsten Geburtstag. Von 23 inhaltlichen Fragen ergab eine den Wohnort, vier führten zu einem Angebot für offene Aufgaben und 18 lieferten keine gesuchte Familienangabe. Alle drei Gegenproben blieben ohne erfundene Details. Ohne verifizierten Datenbestand lässt sich daraus keine Richtigkeitsquote ableiten.

Die Fragen 11 bis 13 finden im lokalen Pilotlauf alle dieselbe Schule. Der Praxistest oben fand vor der Änderung statt.
