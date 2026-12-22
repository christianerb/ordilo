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
