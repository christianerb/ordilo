# Ordilo-Agent auf WhatsApp

Der Pilot bleibt standardmäßig aus. Zuerst Migrationen 0106 bis 0108 nach 0105 anwenden und die neue Serverversion bereitstellen. Erst danach für die ausgewählte Testverbindung beide Servervariablen setzen.

- `ORDILO_AGENT_WHATSAPP=1`
- `ORDILO_AGENT_WHATSAPP_BINDINGS` enthält die freigegebenen Verbindungs-UUIDs, durch Kommas getrennt. Keine Telefonnummern oder Platzhalter verwenden.

Zum Abschalten den ersten Schalter entfernen und die Serverversion neu bereitstellen. Bestehende signierte Vorschläge behalten ihre normale Laufzeit. MCP und App verwenden weiterhin ihre bisherigen Dialoge.

## Abnahme

1. Zwei Testaufgaben für morgen anlegen. „Was steht morgen an?“ und „Was davon kann warten?“ senden.
2. „Die zweite auf Freitag“ muss die zweite angezeigte Aufgabe im Vorschlag zeigen. Vor dem Klick und nach „Ja“ bleiben die Daten unverändert.
3. Per Button bestätigen und in App und MCP das Datum prüfen. Mit einer neuen Liste auch Abbrechen und eine parallele Bearbeitung prüfen.
4. Eine frühere Liste zitieren. Nach 30 Minuten oder sechs neueren Antworten muss Ordilo nachfragen. Nach Entzug und erneuter Erteilung der Rechte darf der alte Bezug nicht zurückkommen.

Der Server speichert die angezeigte Reihenfolge, Filter und gegebenenfalls eine offene Auswahl verschlüsselt am vorhandenen Job. Nur erfolgreich versandte Antworten mit Nachrichtendigest sind referenzierbar. Der Hintergrundjob räumt abgelaufene Einträge minütlich auf. Keine Nachrichten, Schlüssel oder Verbindungsdaten in Logs kopieren.

Der lokale Test in `src/app/api/whatsapp/__tests__/local.test.ts` benötigt eine isolierte lokale Supabase-Instanz mit Migration 0108 und `ORDILO_WA_LOCAL=1`. Modell und Meta sind simuliert. Mit „doch Montag“ lässt sich ein einzelner offener Vorschlag korrigieren. Bei mehreren Vorschlägen direkt auf die passende Nachricht antworten. Erst der neue Button bestätigt die Änderung. Der alte Button wird schon beim Erstellen des Ersatzes ungültig.

## Persönliche Notizen und Antwortwünsche

Mit aktiver KI-Einwilligung und Lesefreigabe gelten diese Befehle nur für die freigeschaltete WhatsApp-Verbindung.

- „Merk dir: Die Schulmappe ist im Flur“ speichert eine von höchstens fünf Notizen mit je 160 Zeichen. Bitte keine Zugangsdaten senden. Der Filter erkennt nur einige typische Muster.
- „Was hast du dir gemerkt?“ zeigt Notizen und Antwortwünsche. „Vergiss Die Schulmappe ist im Flur“ entfernt die passende Notiz. „Vergiss alles“ löscht auch die Antwortwünsche. Bereits gesendete Nachrichten bleiben im Chat.
- „Antworte kurz“ und „Antworte wieder normal“ ändern die Bestätigung nach dem Speichern. „Ohne Emojis“ und „Mit Emojis“ steuern das Häkchen beim Abhaken. Titel bleiben unverändert.

Diese Befehle laufen lokal im Server ohne Modellaufruf. Die Notizen werden nur auf Nachfrage angezeigt. Sie lösen keine Aktionen oder zeitgesteuerten Nachrichten aus. Die Daten bleiben verschlüsselt in `wa_memory` über das 30-Minuten-Fenster hinaus gespeichert. Widerruf, Rollenwechsel oder Trennung löschen sie. Das Abschalten des Piloten allein löscht sie nicht. Vor einem Schlüsselwechsel den Speicher leeren. Alte Daten lassen sich ohne alten Schlüssel nicht mehr lesen.

## Hamburger Schulferien

Der Pilot benötigt Migration 0110, die bestehende Pilotfreigabe und eine einzelne zusätzlich freigegebene Empfängernummer in `ORDILO_WHATSAPP_PILOT_RECIPIENT` (geschütztes Server-Secret, Landesvorwahl und Nummer nur als Ziffern). Die Kombination aus dieser Nummer und einer bereits freigegebenen Verbindung aktiviert Dokumente und Ferien. Es gibt keinen pauschalen Kalenderzugriff. Die Quelle ist die [Ferienübersicht der Stadt Hamburg](https://www.hamburg.de/leben-in-hamburg/ferien-feiertage-termine-378818). Beim Abruf wird weder die Frage noch ein Familieninhalt übertragen.

„Wann sind die Herbstferien?“ sucht den nächsten veröffentlichten Zeitraum. Bei unbekanntem Ort fragt Ordilo nach dem Bundesland. „Hamburg“ gilt als Antwort für diese Anfrage. „Merk dir: Wir sind in Hamburg“ speichert den Ort auch für spätere Anfragen. „Vergiss Wir sind in Hamburg“ entfernt diese Notiz.

„Trag bei uns mal bitte die ganzen Schulherbstferien ein“ liefert den Vorschlag mit beiden Grenztagen und dem Quellenlink. Erst „Eintragen“ am zugestellten Vorschlag schreibt einen ganztägigen Kalendereintrag mit inklusivem Enddatum. „Abbrechen“ schreibt keinen Termin. Ein Vorschlag läuft nach 15 Minuten ab. Ein identischer Zeitraum mit dem Titel „Herbstferien“ oder „Herbstferien Hamburg“ wird beim Bestätigen erkannt. Keine automatische Wiederholung für andere Jahre.

Der Pilot unterstützt einzelne veröffentlichte Hamburger Herbst-, Weihnachts-, Frühjahrs-, Mai- und Sommerferien. Bei fehlenden oder widersprüchlichen Daten bleibt der Kalender unverändert. Andere Länder, bewegliche schulinterne freie Tage und allgemeine Webrecherche sind noch offen.
