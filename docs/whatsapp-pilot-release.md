# WhatsApp-Pilot prüfen

> Für den aktuellen Betrieb gilt die [Startanleitung](whatsapp-launch.md). Die folgenden historischen Pilotschritte beschreiben frühere Freigaben und Tests. Fehlende Agentenfilter öffnen den Zugriff.

1. Vor dem Rollout die freigegebene Verbindung, den Testempfänger und die aktuellen Berechtigungen abgleichen. Nur eine Testverbindung für den Gesprächspiloten verwenden. Im Adminbereich unter WhatsApp die Konfigurationswarnungen prüfen. Der Konfigurationstest prüft weder den Meta-Token noch die Zustellung.
2. Migrationen 0114 bis 0121 und das zugehörige Deployment prüfen. Auf einer isolierten Datenbank den WhatsApp-Integrationstest mit signierten Ereignissen ausführen. Die Tests simulieren Meta und KI.
3. Neue Kalenderänderungen bleiben mit ORDILO_AGENT_CALENDAR_WRITE_BINDING=0 gesperrt. Nur mit ausdrücklicher Freigabe auf dieselbe Verbindung wie ORDILO_AGENT_CALENDAR_BINDING setzen. Für Archivzitate zusätzlich ORDILO_AGENT_ARCHIVE_BINDING und ORDILO_AGENT_ARCHIVE_IDS mit bis zu 20 einzeln freigegebenen eigenen Dokumenten setzen. Zum Sperren ORDILO_AGENT_ARCHIVE_BINDING=0 setzen. Keine IDs in Tickets oder Protokolle kopieren.
4. Über „Meine Freigaben“ den tatsächlichen Umfang kontrollieren. Mit synthetischen Testdaten zuerst Abbruch, dann Bestätigung und einen zweiten Klick prüfen. Kalenderänderungen nur für einen eigenen Testtermin. Keine Anmeldungen, Buchungen oder Zahlungen.
5. Mindestens 20 kurze, direkt aufgenommene Sprachnachrichten mit Einwilligung der Testperson prüfen. Text und Sprache getrennt messen. Ziel für einfache Anfragen sind unter drei beziehungsweise fünf Sekunden bis zur Antwort am Gerät. Das Dashboard misst nur ab Warteschlange bis zur Annahme durch Meta. Zustellung und fehlende Antworten separat erfassen. Keine Inhalte, Rufnummern oder Audiodateien in Messprotokolle aufnehmen.
6. Nur nach konkreter Bestätigung eine Erinnerung oder ein einmaliges Briefing testen. Versand innerhalb der letzten 30 Sekunden vor dem Ziel, keine nachträgliche Auslösung. Eine pünktliche Zustellung am Gerät lässt sich damit nicht garantieren.

## Bei Fehlern

Bei fremden Daten, unbestätigten Änderungen, doppelten Nachrichten oder verspätetem Versand den Pilotbetrieb stoppen. Die betroffene Verbindung in Ordilo trennen. Bei Bedarf die betroffenen Freigaben entfernen, erneut deployen und die Sperre prüfen. Den Gesprächspiloten über ORDILO_AGENT_LOOP abschalten. Bereits an Meta übergebene Nachrichten können nicht zurückgerufen werden. Keine Migration zurückdrehen oder bestätigte Einträge pauschal löschen. Vor erneuter Freigabe den Fehler mit synthetischen Daten nachstellen und den Integrationstest wiederholen.

## Wiederkehrende Briefings und Familienhinweise

- Migration 0133 vor dem neuen Worker ausrollen. Sie ergänzt eine Ansicht und drei Funktionen für die Serverrolle. Bestehende Zeitpläne bleiben erhalten. Lokal mit `bash scripts/test-whatsapp.sh` auf einer isolierten Datenbank prüfen.
- Mit einem freigegebenen Testkonto „Morgenbriefing um 7:30“, „Hinweise an“ und „Meine Briefings“ prüfen. Im Kalender zwei überlappende Termine anlegen. Der Hinweis nennt die Uhrzeit und lässt die Titel weg. Zwei direkt aufeinanderfolgende Termine lösen keinen Hinweis aus.
- An einem Tag ohne Konflikt eine offene Aufgabe für heute eintragen. Ab 15 Uhr kann der tägliche Hinweis darauf aufmerksam machen. Nach „Hinweise aus“ darf auch ein wartender Ersatz-Push für diesen Hinweis nicht mehr versendet werden. Tages- und Wochenbriefings haben eigene Schalter.
- Die Datenbank reserviert jede Versandart einmal pro Verbindung und lokalem Tag. Nach einer eindeutigen Ablehnung ohne Ersatzkanal kann der nächste Lauf im Zeitfenster erneut versuchen. Bei unklarer Antwort oder Absturz nach der Reservierung kann eine Nachricht ausfallen. Die Reservierung dann nicht manuell zurücksetzen.
- Bei HTTP 503 den Scheduler und die Anzahl der Fehler unter `whatsapp.proactive_failed` prüfen. Ein angenommener WhatsApp-Auftrag oder ein eingereihter Push belegt keine Zustellung am Gerät. Für einen Stopp aller wiederkehrenden Nachrichten `ORDILO_AGENT_PROACTIVE_BINDING=0` setzen und den Worker neu deployen.
