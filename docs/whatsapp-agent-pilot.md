# Ordilo-Agent auf WhatsApp

Der Pilot bleibt standardmäßig aus. Zuerst Migration 0106 und 0107 nach 0105 anwenden und die neue Serverversion bereitstellen. Erst danach für die ausgewählte Testverbindung beide Servervariablen setzen.

- `ORDILO_AGENT_WHATSAPP=1`
- `ORDILO_AGENT_WHATSAPP_BINDINGS` enthält die freigegebenen Verbindungs-UUIDs, durch Kommas getrennt. Keine Telefonnummern oder Platzhalter verwenden.

Zum Abschalten den ersten Schalter entfernen und die Serverversion neu bereitstellen. Bestehende signierte Vorschläge behalten ihre normale Laufzeit. MCP und App verwenden weiterhin ihre bisherigen Dialoge.

## Abnahme

1. Zwei Testaufgaben für morgen anlegen. „Was steht morgen an?“ und „Was davon kann warten?“ senden.
2. „Die zweite auf Freitag“ muss die zweite angezeigte Aufgabe im Vorschlag zeigen. Vor dem Klick und nach „Ja“ bleiben die Daten unverändert.
3. Per Button bestätigen und in App und MCP das Datum prüfen. Mit einer neuen Liste auch Abbrechen und eine parallele Bearbeitung prüfen.
4. Eine frühere Liste zitieren. Nach 30 Minuten oder sechs neueren Antworten muss Ordilo nachfragen. Nach Entzug und erneuter Erteilung der Rechte darf der alte Bezug nicht zurückkommen.

Der Server speichert die angezeigte Reihenfolge, Filter und gegebenenfalls eine offene Auswahl verschlüsselt am vorhandenen Job. Nur erfolgreich versandte Antworten mit Nachrichtendigest sind referenzierbar. Der Hintergrundjob räumt abgelaufene Einträge minütlich auf. Keine Nachrichten, Schlüssel oder Verbindungsdaten in Logs kopieren.

Der lokale Test in `src/app/api/whatsapp/__tests__/local.test.ts` benötigt eine isolierte lokale Supabase-Instanz mit Migration 0107 und `ORDILO_WA_LOCAL=1`. Modell und Meta sind simuliert. Mit „doch Montag“ lässt sich ein einzelner offener Vorschlag korrigieren. Bei mehreren Vorschlägen direkt auf die passende Nachricht antworten. Erst der neue Button bestätigt die Änderung. Der alte Button wird schon beim Erstellen des Ersatzes ungültig.
