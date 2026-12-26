# Persönliche Post und Kalender in WhatsApp

Jede Freigabe gehört zu genau einer aktiven WhatsApp-Verbindung mit Lesezugriff und KI-Einwilligung. Sie gilt ausschließlich für die Person, die das Konto verbindet. Die Verbindung berechtigt weder zum Versand von E-Mails noch zum Ändern von Terminen.

## Einrichtung im eigenen Projekt

1. Migration 0137 anwenden. Die Tabelle enthält ausschließlich verschlüsselte Zugriffsberechtigungen und die einmalige Zuordnung des Freigabevorgangs. Die App hat keinen direkten Tabellenzugriff.
2. Eine kanonische HTTPS-Adresse ohne abschließenden Schrägstrich in `ORDILO_CONNECT_ORIGIN` eintragen. Für `ORDILO_CONNECT_KEY` einen separaten zufälligen 32-Byte-Schlüssel als 64 Hex-Zeichen im serverseitigen Secret Store hinterlegen. Ein Schlüsselwechsel erfordert eine neue Freigabe.
3. Pro Anbieter eine Webanwendung einrichten. Für Google `ORDILO_GOOGLE_CLIENT_ID` und `ORDILO_GOOGLE_CLIENT_SECRET` setzen, für Microsoft `ORDILO_MICROSOFT_CLIENT_ID` und `ORDILO_MICROSOFT_CLIENT_SECRET`. Nur für konfigurierte Anbieter erscheinen Schaltflächen.
4. Die jeweilige vollständige Rücksprungadresse mit der kanonischen HTTPS-Adresse registrieren. Google verwendet die Pfade `/api/connections/sources/gmail` und `/api/connections/sources/google-calendar`. Microsoft verwendet `/api/connections/sources/outlook` und `/api/connections/sources/outlook-calendar`. Microsoft muss Anmeldungen am Endpunkt `common` unterstützen.
5. Die von den Anbietern verlangten Freigaben vor dem öffentlichen Betrieb abschließen. Für Gmail gelten die Vorgaben für eingeschränkte Berechtigungen. Die Abfrageparameter der Rücksprungadressen aus Zugriffsprotokollen und Analytik ausschließen.
6. Unter Familie → Einstellungen → Verbindungen die eigene WhatsApp-Nummer wählen und das gewünschte Konto für Post oder Kalender freigeben. Änderungen der WhatsApp-Rechte und ein Widerruf löschen die gespeicherten Berechtigungen. Beim Trennen in Ordilo wird die lokale Verknüpfung entfernt. Die externe App-Freigabe lässt sich zusätzlich beim Anbieter widerrufen.

## Leseumfang

| Quelle | Berechtigung | Abfrage |
| --- | --- | --- |
| Gmail | gmail.metadata | Betreff und Datum ungelesener Nachrichten im Posteingang |
| Outlook Mail | Mail.ReadBasic | Betreff und Datum ungelesener Nachrichten im Posteingang |
| Google Kalender | calendar.events.readonly | Titel und Uhrzeit im Hauptkalender |
| Outlook Kalender | Calendars.ReadBasic | Titel und Uhrzeit im Standardkalender |

Der Server fordert jede Quelle getrennt an. Microsoft erhält zusätzlich `offline_access` für das Erneuern des Zugriffs. Eine Freigabe kann beim Anbieter weiter reichen als die in der Tabelle genannte Abfrage. Ordilo übernimmt keine Inhalte in die Familienablage. Bereits zugestellte Chatnachrichten bleiben in WhatsApp sichtbar.

## Beispiele im verbundenen Chat

- „Zeig mir neue Mails in Gmail“ oder „Was gibt es Neues bei Outlook?“ zeigt bis zu fünf ungelesene Betreffzeilen aus dem Posteingang.
- „Was steht morgen in meinem Google Kalender?“ oder „Outlook Kalender heute“ zeigt bis zu acht Termine für den Berliner Kalendertag.

Fragen direkt als Text schicken. Weiterleitungen, Antworten auf andere Nachrichten und Sprachaufnahmen öffnen kein verbundenes Konto. Vor der Abfrage und vor der Auslieferung wird die Verbindung erneut geprüft. Bei einer Trennung oder einer neuen Freigabe verfällt die vorbereitete Antwort.

## Kalender vom iPhone

Migration 0139 und ein neues iOS-Binary mit expo-calendar sind erforderlich. Der Schlüssel ORDILO_CONNECT_KEY genügt für diese Quelle. Der native Kalenderdialog bestimmt genau einen Kalender. Die App sendet nur Titel, Beginn, Ende und Ganztagsmerkmal für den laufenden Tag und die kommende Woche. Die Auswahl bleibt auf dem Gerät. Bei einer Aktualisierung prüft die App zuerst die persönliche Freigabe und lädt erst dann die Termine. Der Hintergrunddienst entfernt die verschlüsselte Kopie nach fünf Tagen Inaktivität beim nächsten stündlichen Lauf. Nach einem Widerruf kann ein veraltetes Gerät keine neue Kopie anlegen.

Zum Testen in den WhatsApp-Einstellungen der App einen Testkalender auswählen. „Was steht morgen in meinem iPhone-Kalender?“ zeigt den Stand der letzten Synchronisierung und Berliner Zeiten. Bei Änderungen die App erneut öffnen. Nach Trennung in Ordilo die Abfrage wiederholen. Keine Titel dürfen mehr erscheinen. Auf iOS erfordert der Kalenderzugriff die Systemfreigabe für vollständigen Zugriff. Ordilo schreibt keine Termine auf das Gerät.
