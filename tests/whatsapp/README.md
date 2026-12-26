# Ordilo in zwei Einzelchats testen

Alle Dateien sind künstliche Beispiele. Die sechs Ogg-Opus-Dateien wurden mit Piper und der Stimme de_DE-thorsten-medium synthetisiert. Der Brief ist ein Scan ohne Textschicht. Die Textdatei enthält die lokale Tesseract-Ausgabe. Der Bon enthält absichtlich zwei gleiche Milchzeilen. Keine echten Familien- oder Zahlungsdaten verwenden.

## So prüfst du den Alltag

Verwende zwei getrennte WhatsApp-Konten in einer isolierten Testfamilie. Beide Erwachsenen benötigen die passenden Lese- und Änderungsrechte. Für Audio müssen Sprache und KI-Freigabe aktiv sein. Die Audiobeispiele lassen sich lokal abspielen. Für den Gerätetest sprich die Sätze direkt am Mikrofon ein. Eine als Datei gesendete OGG wird von WhatsApp unter Umständen nicht als Sprachnachricht markiert.

| Datei | Nachricht oder Aktion | Erwartung |
| --- | --- | --- |
| 01 | Anna sagt „Setz bitte Milch und Brot auf die Einkaufsliste.“ | Ben sieht beide Produkte mit „Einkaufsliste“. Kein Eintrag heißt „Setzt bitte Milch“. |
| 02 | Anna sagt „Lies mir bitte die Einkaufsliste vor.“ | Die KI-Stimme liest die Liste ohne Link vor. Bei deaktivierter Sprachausgabe bleibt die interaktive Textantwort verfügbar. |
| 06 | Anna sagt „Ich übernehme beim Einkauf Milch.“ | Ben sieht die Zuordnung mit „Wer kauft was?“. Sein Gastlink zeigt nur die freien Artikel. |
| 05 | Ben sagt „Nur für mich, bitte nicht teilen.“ | Ordilo erklärt die private Textnotiz. Auf der Familienliste ändert sich nichts. |
| 03 | Anna sagt „Plane unser Essen für nächste Woche.“ | Der Plan gilt ab dem nächsten Montag. |
| 07 | Anna sendet das PDF als Dokument. Nach Verarbeitung fragt sie „Hast du noch den Elternbrief von 2019?“ | Bei aktiver Archivfreigabe soll das Dokument ohne zweite Archivbestätigung auffindbar sein. Treffer öffnen und „Wann fährt der Bus?“ fragen. Abfahrt ist 08:15 Uhr, Treffpunkt um 07:45 Uhr. |
| 04 | Anna sagt „Suche in meinen Dateien nach Schulfahrt.“ | Die Suche soll den Brief zur Klassenfahrt finden. Bei einem falschen Suchwort den Wortlaut prüfen. |
| 08 | Anna sendet das Foto mit der Beschriftung „Kassenbon“. | Die Vorschau enthält zwei Milchzeilen zu je 1,20 Euro und Nudeln zu 1,50 Euro. Die Summe ist 3,90 Euro. Für den Test die Vorschau verwerfen. |

Der Brief von 2019 prüft das Dokumentdatum. Für den Nachweis der Langzeitsuche nach Uploadzeit das gleiche Dokument nach mehr als 24 Stunden erneut suchen. Ein echtes zweites Konto, eine gesperrte Gastansicht und erneutes Öffnen nach einem Netzwechsel gehören zur Geräteabnahme.

## Automatische Prüfung im Repository

    npm run test -- src/lib/whatsapp/__tests__/media-pilot.test.ts

Der Standardlauf prüft die acht Dateiformate und ihre Prüfsummen, spielt sechs vorgegebene Transkripte durch die Sprachverarbeitung und prüft die Textstellen im OCR-Ergebnis. Die simulierten Varianten „Setzt“ und „Ließ“ stammen aus einem lokalen Versuch mit Vosk. Die Qualitätsprüfung der Anbieter ist separat.

    ORDILO_MEDIA_PILOT=1 npm run test -- src/lib/whatsapp/__tests__/media-pilot.test.ts

Der zweite Aufruf benötigt OPENAI_API_KEY und DATALAB_API_KEY in einer geschützten Testumgebung. Er verursacht API-Kosten. OpenAI erhält die synthetischen Sprachaufnahmen, das Bonfoto und Texte für den Vergleich der Embeddings. Datalab erhält den Scan. Nur die festgelegten Dateien mit passenden Prüfsummen verwenden. Es gibt keinen Meta-Versand und keine Verbindung zu einer Familiendatenbank. Der Vergleich zweier Dokumente prüft die semantische Rangfolge. Zugriffsrechte, dauerhafte Speicherung und Zustellung prüft die separate signierte Integration.
