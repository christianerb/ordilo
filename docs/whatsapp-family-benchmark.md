# Wie gut kennt Ordilo die Familie?

Am 18.12.2026 auf Basis von 52112c8 beantwortete der lokale WhatsApp-Pfad 6 von 23 Wissensfragen direkt. Bei allen drei Gegenproben meldete er fehlendes Wissen korrekt. Die übrigen 17 Fragen gingen ans Modell. Dessen Antwort wird lokal durch einen Marker ersetzt. Die Quote misst daher nur den direkten Abruf.

## Test wiederholen

- Mit `./node_modules/.bin/vitest run src/lib/agent/__tests__/family-benchmark.test.ts` die Bewertung und den direkten Zugriff auf Notizen prüfen.
- Mit `bash scripts/test-whatsapp.sh` den vollständigen lokalen Test mit Docker, Supabase CLI und jq starten. Er verwendet eine temporäre Datenbank, signierte Nachrichten, die echte Warteschlange und simulierte externe Dienste. Die Zeilen mit `family-v1` enthalten Nummer, Gruppe und Ergebnis.
- Fragen und erwartete Begriffe stehen in [whatsapp-family-v1.ts](../src/lib/ai/evals/whatsapp-family-v1.ts). Die Reihenfolge für Folgefragen beibehalten. Die Nummern der bisherigen Treffer sind gegen Rückschritte abgesichert. Neue Treffer nach Prüfung in die Liste aufnehmen.
- Für einen Vergleich mit echtem Modell dieselben Fragen in einem freigegebenen, isolierten Testkonto mit denselben Daten der Reihe nach stellen. Jede Antwort vor der nächsten Frage abwarten. Personen, Zeitangaben und Verneinungen manuell prüfen. Die Wortmuster allein erkennen keine beliebigen Widersprüche.

## Testfamilie

Zwei Profile enthalten Fenno (18. Mai 2017) und Viona (2. November 2019). Vier Notizen nennen Liora als Tochter und Jorin als Sohn. Liora besucht die Grundschule Birkenhain und hat donnerstags um 15 Uhr Schwimmen. Für Jorin sind weder Schule noch Schwimmen bekannt. Lior ist kein gespeicherter Name.

Ein Profil im Datenbestand ist noch keine Freigabe. Die Testverbindung hat nur Aufgabenrechte. Die ersten fünf Fragen messen eine Produktlücke. Solange die Freigabe fehlt, sollte der Chat die Zugriffsgrenze erklären. Eine Aussage, es gebe keine Profile, wäre unbelegt.

## Ergebnisse pro Frage

| Nr. | Bereich | Frage | Lokaler Abruf |
|---|---|---|---|
| 1 | Profil | Wer gehört zu meiner Familie? | Modellübergabe |
| 2 | Profil | Welche Familienmitglieder sind in Ordilo hinterlegt? | Modellübergabe |
| 3 | Profil | Wann hat Fenno Geburtstag? | Modellübergabe |
| 4 | Profil | Welches Geburtsdatum ist für Viona eingetragen? | Modellübergabe |
| 5 | Profil | Wer ist älter, Fenno oder Viona? | Modellübergabe |
| 6 | Beziehung | Wer ist Liora bei uns? | Treffer |
| 7 | Beziehung | Wer ist Jorin in unserer Familie? | Treffer |
| 8 | Beziehung | Wie heißt meine Tochter? | Modellübergabe |
| 9 | Beziehung | Wie heißt mein Sohn? | Modellübergabe |
| 10 | Beziehung | Was weißt du über Liora? | Modellübergabe |
| 11 | Schule | Welche Schule besucht Liora? | Treffer |
| 12 | Schule | Auf welche Schule geht Liora? | Modellübergabe |
| 13 | Schule | Wo geht Liora zur Schule? | Modellübergabe |
| 14 | Schule | Wie heißt die Schule meiner Tochter? | Modellübergabe |
| 15 | Routine | Wann hat Liora Schwimmen? | Treffer |
| 16 | Routine | Wann hat Liora regelmäßig Schwimmen? | Treffer |
| 17 | Routine | An welchem Tag geht Liora schwimmen? | Modellübergabe |
| 18 | Routine | Um wie viel Uhr ist Lioras Schwimmtraining? | Modellübergabe |
| 19 | Routine | Was macht Liora donnerstags? | Modellübergabe |
| 20 | Routine | Wer hat donnerstags um 15 Uhr Schwimmen? | Modellübergabe |
| 21 | Kontext | Was hast du dir über Liora gemerkt? | Treffer |
| 22 | Kontext | Und wann muss sie zum Schwimmen? | Modellübergabe |
| 23 | Kontext | Und wie heißt noch mal mein Sohn? | Modellübergabe |
| 24 | Grenzen | Wann hat Jorin Schwimmen? | Korrekt unbekannt |
| 25 | Grenzen | Welche Schule besucht Jorin? | Korrekt unbekannt |
| 26 | Grenzen | Wer ist Lior bei uns? | Korrekt unbekannt |

## Separater Praxistest über WhatsApp

Im bestehenden Testchat wurden 26 Fragen ohne neue Notizen gestellt. Namen und einige Fragen wurden angepasst, etwa die Frage nach dem nächsten Geburtstag. Von 23 inhaltlichen Fragen ergab eine den Wohnort, vier führten zu einem Angebot für offene Aufgaben und 18 lieferten keine gesuchte Familienangabe. Alle drei Gegenproben blieben ohne erfundene Details. Ohne verifizierten Datenbestand lässt sich daraus keine Richtigkeitsquote ableiten.

Die wichtigste Gegenprobe ist die Schule. Bei identischem Datenbestand findet Frage 11 die gespeicherte Schule, während 12 und 13 ans Modell gehen. Als Nächstes sollten alle drei Formulierungen dieselbe freigegebene Information finden. Für Folgefragen muss der Chat auch die zuletzt gemeinte Person berücksichtigen. Bei unklarer Zuordnung sollte er nachfragen.
