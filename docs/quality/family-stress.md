# Zehn Familien über ein Jahr

## Alltagshilfen

Mit „Morgenbriefing an“ und „Mitdenken an“ können im bestehenden WhatsApp-Briefing zusätzliche Hinweise erscheinen. Die Familie erhält dafür keine weiteren Nachrichten.

- Ordilo erkennt Schwimmen, Fechten, Sport und Wandern in ausgewählten Routinen oder freigegebenen Kalendereinträgen für morgen und erinnert an die Ausrüstung.
- Bei Überschneidungen nennt der Tagesüberblick nach Möglichkeit zwei bereits sichtbare Einträge. Gleiche Uhrzeiten sind ein Anlass zum Nachfragen. Zwei Personen können durchaus gleichzeitig an verschiedenen Orten sein.
- Am nächsten Morgen kann Ordilo eine noch offene Aufgabe vom Vortag aufgreifen. Aus einem unverbindlichen Gespräch entsteht keine Aufgabe.
- Bei einer zugewiesenen Fahrt fragt Ordilo nach der Übergabe. Die Zuordnung belegt weder eine Zusage noch die tatsächliche Abholung.
- Wenn Lernen und Kalenderzugriff aktiviert sind, erkennt Ordilo ausgewählte Freizeitaktivitäten zum dritten Mal am selben Wochentag zur selben Uhrzeit. Erst eine Bestätigung per „Merk dir“ legt eine gemeinsame Notiz an.

## Lokale Tests

Die automatisierten Tests prüfen unter anderem 120 Tagesübersichten mit synthetischen Aufgaben und Kalenderdaten, darunter zehn ausgefallene Kalenderabfragen. Ein weiterer Test prüft zehn getrennte Familien mit je einem WhatsApp-Konto in einer lokalen Supabase. Jede Familie speichert eine andere gemeinsame und eine private Angabe. Nach einem simulierten Jahr ruft sie beide wieder ab. Der kleine Durchlauf benötigt keinen Modellschlüssel.

```sh
ORDILO_STRESS=1 ORDILO_STORIES=smoke ORDILO_STORY_RUN=stress-local bash scripts/test-whatsapp.sh
```

## Kostenpflichtiger Modelltest

Für Node 22, Docker, Supabase CLI und jq. OPENAI_API_KEY muss außerhalb des Projekts bereitstehen. Für jeden Lauf einen eigenen Namen verwenden. Nur synthetische Nachrichten einsetzen.

```sh
ORDILO_STRESS=1 ORDILO_STORIES=live ORDILO_STORY_RUN=stress-live bash scripts/test-whatsapp.sh
```

Der Katalog enthält je Familie 500 signierte Nachrichten. Zwölf Blöcke mit je 41 Nachrichten und acht Fragen an Tag 365 ergeben insgesamt 5.000. Davon betreffen pro Familie 192 Nachrichten das Einlagern und 200 das Wiederfinden von Gegenständen. 36 behandeln persönliche Angaben, Korrekturen und private Notizen. 72 prüfen Familienbeziehungen, Rechnen, Planung, Tagesüberblicke und Wissensgrenzen. Die Familien nutzen dieselben Satzmuster mit wechselnden Namen, Werten und Orten. Diese Gewichtung misst vor allem das Gedächtnis. Sie ist keine repräsentative Stichprobe aus dem Alltag.

Der Test simuliert den WhatsApp-Versand und verschiebt die Zeitstempel im gemeinsamen Speicher sowie den Verbrauchstag ausschließlich in der temporären Datenbank. Die echte Uhr für Kalendertermine wird nicht verstellt. Der Worker entscheidet wie im Betrieb, wann ein Modell nötig ist. Private Befehle dürfen kein Modell aufrufen. Pro Nachricht können mehrere Aufrufe entstehen.

Die lokale Datei test-results/ordilo/stories-stress-live.jsonl enthält die Antworten, aufgerufenen Modelle, Fehler und die Dauer bis zur simulierten Zustellung einschließlich Warteschlange. Die USD-Schätzung verwendet die hinterlegten Modellpreise. Unbekannte Kosten bleiben offen. Die Bewertung prüft die Speicherung, erwartete Textmuster und Fehlerzustände. Für Aussagen ohne Antwortmuster kann auch eine inhaltlich unvollständige Bestätigung bestehen. Die zehn abschließenden Inventarzeilen zählen separat.

## Messung vom 22. Dezember 2026

Die 5.000 unterschiedlichen Fälle sind durch Familie, simulierten Tag und Schritt definiert. Zehn Familien verwenden ähnliche Vorlagen. Das sind keine 5.000 unabhängig erfundenen Gespräche. Der Test hatte zwei Unterbrechungen. Die ersten Versuche verteilen sich deshalb auf drei Programmstände. Auch das Endergebnis kombiniert mehrere Läufe.

| Auswertung | Bestanden | Nachrichten mit Modell | Median | 95. Perzentil |
|---|---:|---:|---:|---:|
| Erster Versuch je Fall | 4.923 von 5.000 | 3.838 | 1,31 s | 3,60 s |
| Letzter Versuch je Fall | 5.000 von 5.000 | 3.625 | 1,23 s | 3,31 s |

Beim ersten Versuch gab es 27 unvollständige Antworten, 15 fehlende Einträge, 13 als Frage missverstandene Aussagen, zwölf Fälle mit Fehler beim Modellaufruf und zehn ausbleibende Antworten. Die Prüfung auf missverstandene Aussagen wurde nach Sichtung der Antworten rückwirkend ergänzt. Die Zeitwerte erfassen nur eingegangene Antworten.

Insgesamt wurden 6.444 Nachrichten einschließlich Wiederholungen verarbeitet. 5.794 erfolgreiche Aufrufe von gpt-5.6-luna, 5.100 von gpt-5.6-terra und acht Embedding-Aufrufe wurden erfasst. Die Schätzung beträgt 57,57 USD für die berechenbaren Nachrichten. Für acht Nachrichten fehlen vollständige Preisdaten. Fehlgeschlagene Aufrufe können weitere Kosten verursachen.

1. Bei 1.330 Nachrichten stoppte der Test nach einer Gruppe mit zehn Transportfehlern. Die Ursache ließ sich nicht belegen.
2. 180 unabhängige bestandene Fragen wurden übernommen. Nach 2.580 weiteren Nachrichten stoppte der Test wegen fehlender Antworten. Alle 1.120 bis dahin geprüften Ablageorte waren gespeichert.
3. Der Test baute diese 1.120 Orte aus den geprüften Originalaussagen in einer neuen lokalen Datenbank auf. Die gespeicherten Formulierungen können sich dabei ändern. Persönliche Angaben und fehlerhafte Fälle wurden erneut verarbeitet. Nach 2.490 Nachrichten waren alle Fälle abgedeckt und 1.920 Orte in der Datenbank vorhanden. Zwölf Suchfragen scheiterten.
4. Der gezielte Nachtest erfasste zwölf Ablageorte und zwölf Fragen. Bei der Kabeltrommel fehlte weiterhin der Ort in der Antwort.
5. Die erneute Prüfung mit der strengeren Bewertung umfasste 18 Nachrichten. Die Kabeltrommel wurde gefunden. Zwei Bestätigungen scheiterten an der fehlenden Speicherversion.
6. Beide Aussagen wurden nach der Korrektur neu gesendet und erfolgreich gespeichert. Für gezielte Nachtests wurden die übrigen bereits geprüften Orte aus den ursprünglichen Nachrichten rekonstruiert.

Das Ergebnis belegt weder einen störungsfreien Dauerbetrieb noch 100 Prozent Zuverlässigkeit für neue Gespräche. Die zehn letzten Inventare sind getrennt von den Nachrichtenergebnissen zu lesen.

## Auswertung und Wiederaufnahme

Lokale Protokolle in zeitlicher Reihenfolge angeben. Der Bericht weist erste und letzte Ergebnisse getrennt aus, zählt Wiederholungen bei den Kosten mit und lehnt doppelte oder unvollständige Fälle ab. Die Prüfung der Inventare erfolgt im Integrationstest.

```sh
node --experimental-strip-types scripts/report-family-stress.ts test-results/ordilo/stories-stress-{1,2,3,4,5,6}.jsonl
```

Für die Wiederaufnahme des Modelltests kann ORDILO_STRESS_PRIOR eine durch Kommas getrennte Liste vorheriger Laufnamen enthalten. Erfolgreich geprüfte Ortsangaben werden aus dem Testkatalog rekonstruiert. Persönliche Angaben, nicht bestandene Gruppen und Fragen am Jahresende werden erneut gesendet. ORDILO_STRESS_LOCATIONS=1 beschränkt einen gezielten Nachtest auf offene Suchfragen samt zugehöriger Speicherung und missverstandene Aussagen. Dafür ist ein vollständiger vorheriger Katalog erforderlich.
