# WhatsApp Cloud API pilot

> Für den aktuellen Betrieb gilt die [Startanleitung](whatsapp-launch.md). Die folgenden historischen Pilotschritte beschreiben frühere Freigaben und Tests. Fehlende Agentenfilter öffnen den Zugriff.

Apply 0104 after 0103. Configure the following server variables in the target environment. Missing or invalid configuration disables linking and webhooks.

- WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_NUMBER are the Meta sending number ID and its international phone number (digits only).
- WHATSAPP_GRAPH_VERSION is the supported Graph API version chosen for the Meta app, including the leading v.
- WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN and WHATSAPP_ACCESS_TOKEN are distinct server credentials. Use the Meta app secret for webhook signatures, a separate random verification value and a messaging token with access to the configured number.
- WHATSAPP_DATA_KEY is a separate random 32-byte key encoded as 64 hex characters. Keep it stable. Rotation requires draining pending jobs and re-linking numbers.

Register the HTTPS callback /api/whatsapp/webhook and subscribe to messages. Never log the webhook query, request body, recipient, credentials or message contents. Confirm a direct message from an allowed test recipient. Delivery status events do not trigger commands. Replies are sent only within the inbound 24-hour window. Recurring updates can use approved templates outside that window. Groups are unsupported. Incoming files require the separate document pilot below.

In Verbindungen choose WhatsApp verbinden. Send the prepared message, return to Ordilo, refresh and check the last four digits before granting access. Send Offene Aufgaben to list the first eight open tasks. Stopp disconnects the number. A new link invalidates the previous unused link for this account and family.

The webhook verifies the raw HMAC, writes one durable job per provider message and returns before delivery. The worker runs after the response and on the existing jobs schedule. Encrypted inbox and outbox phases have separate retry counts. Sent content is erased immediately. A timeout after Meta accepts a message can cause a duplicate reply. The worker cannot guarantee exactly-once network delivery. Message digests support deduplication. Short-lived references and encrypted offers are removed with the job after 25 hours. Explicit personal notes have separate retention as documented in whatsapp-agent-pilot.md.

Before live rollout verify Meta terms, recipient eligibility, privacy notices and support process. Use a disposable database for supabase/tests/whatsapp.sql. See [Meta webhook verification](https://developers.facebook.com/docs/graph-api/webhooks/getting-started) and [messaging policy](https://business.whatsapp.com/policy/).

## Task dialog

Apply 0105 before enabling free text. It adds a daily reservation, encrypted single-turn clarification and a link between an existing action proposal and its outbound message. The current question and at most one preceding clarification request from the same binding go to the configured OpenAI model after consent and quota checks. No task list, recipient number or app chat history is included. Clarification context stops being usable after ten minutes and is purged every minute. Only the task fields needed for confirmation are stored in the shared proposal. Its expiration is 15 minutes. A proposal is never executed by the model.

Offene Aufgaben, Hilfe, Stopp and decision buttons work without AI. Free text can search open tasks, create, reschedule, rename, clear a due date or complete tasks. Up to five requests in one message get separate replies and independent decisions. Narrow a search by date when over 100 tasks match the date range. Only a signed interactive response to the delivered message with the same active sender and binding can decide a proposal in WhatsApp. A free-text Ja cannot. Verify the jobs schedule from 0095 and 0096 for retries.

Run supabase/tests/whatsapp_dialog.sql in a disposable local stack. For the integration test set ORDILO_WA_LOCAL=1 and provide the local NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in the process environment. Run `npm run test -- src/app/api/whatsapp/__tests__/local.test.ts`. All external calls are stubbed. The test uses real local auth, webhook signatures, worker, database and MCP read projection.

Before rollout run the following with a Meta test device and synthetic data.

1. Link and approve a test number. Send “Erinnere mich Freitag an den TÜV”. Verify the exact date. Cancel and check that no task appeared.
2. Repeat and tap Anlegen. Redeliver the same event. Check for exactly one task on mobile, web and MCP.
3. Propose Monday via MCP, approve in Ordilo, then ask for Offene Aufgaben. Check the changed date. Try two similar titles and confirm a clarification appears.
4. Send Stopp and try an old button after linking again. Confirm it cannot change the task. Send Hilfe for the support address.

## Dokumente über WhatsApp

Für den Dokumententest den Agenten auf die Testverbindung begrenzen. Erst Migration 0109 nach 0108 anwenden. Das Server-Secret `ORDILO_WHATSAPP_PILOT_RECIPIENT` beschränkt bei gesetztem Wert die Empfängernummer. Für Ferien gelten zusätzlich die [Freigaben der jeweiligen Aktion](whatsapp-agent-pilot.md#hamburger-schulferien). Beide Schalter des [Agentenpiloten](whatsapp-agent-pilot.md) müssen aktiv sein. Ab Migration 0135 gilt die automatische Ablage für Verbindungen mit Lesefreigabe und KI-Einwilligung. Vor der Umstellung bestehende Nutzer über die automatische Familienablage informieren.

1. Eine erfundene PDF-, JPG- oder PNG-Datei bis 4 MiB im Einzelchat senden. Ohne Begleittext oder mit einem klaren Ablagewunsch bestätigt Ordilo den Empfang. „Bitte speichere das nicht“ oder „Please don’t save this“ müssen schon den Download verhindern, auch bei Weiterleitungen. Bei einem unklaren Begleittext muss zuerst die signierte Auswahl „Ja, ablegen“ bestätigt werden. „Abbrechen“ und ein fremder Button dürfen keinen Download auslösen.
2. Dieselbe Webhook-ID erneut zustellen. Es bleibt bei einem Download. Bei einer neuen Nachricht mit gleichem Inhalt prüft der Server die Bytes erneut. Seit Migration `0153` erkennt ein geschützter Prüfwert identische neue Uploads derselben Verknüpfung. Es entsteht kein zweiter OCR-Auftrag. Für eine andere Person gilt ein anderer Prüfwert. Unbedenkliche Dateinamen bleiben als Anzeigetext erhalten. Im privaten Speicher bleibt der Name neutral. Ablage, Prüfwert und OCR-Auftrag werden gemeinsam in der Datenbank gespeichert.
3. Ein Foto einer Einladung ohne Begleittext senden und abwarten. Ordilo bestätigt den Eingang und meldet sich nach dem Einlesen von selbst. Die Meldung nennt Anlass, Tag, Uhrzeit, Ort und Abholzeit und fragt mit „Eintragen“ und „Nein, danke“, ob der Termin in den Familienkalender soll. „LFG“ zeigt den Knopf erneut, erst der Klick trägt ein. Dafür ist Migration `0157` nötig. Danach mit einem bereits eingetragenen, einem vergangenen und einem überschneidenden Termin sowie einem Elternbrief ohne Termin wiederholen. Ein weiteres Foto senden und direkt per Sprachnachricht danach fragen. Wenn die Analyse noch läuft, wird die Frage verschlüsselt vorgemerkt und nach der Verarbeitung beantwortet. Nach einer Zwischenfrage ohne Zitat auf das Foto zurückkommen. Ordilo sucht den letzten eigenen Anhang unter den letzten 16 Antworten innerhalb von 24 Stunden. Nach 30 Minuten und weiteren Nachrichten muss man die Datei zitieren. Während der Verarbeitung dieselbe Frage umformulieren und nach dem Stand fragen. Auch nach zwei Durchläufen zur Freigabe wartet nur eine Zusammenfassung auf den Versand. Bei einer Einladung für morgen auch den Tagesüberblick prüfen. Die Einladung erscheint als Hinweis aus der Datei. Nach dem Kalendereintrag fragen, dann im selben Chat einen Termin aus der Einladung anfordern. Erst der Klick auf die Vorschau darf ihn anlegen. Ein zweiter Klick darf keinen weiteren Termin anlegen. Für ältere Dateien die ursprüngliche Nachricht oder die passende Bestätigung zitieren. Alternativ reicht „Suche in meinen Dateien nach Elternabend“. Ordilo hält dafür pro verknüpfter Datei einen geschützten Prüfwert der Eingangsbestätigung vor. Alte Aktionsbuttons bleiben abgelaufen. Ein Widerruf sperrt den Zugriff.
4. „Was muss ich tun“ und „¿Cuál es la fecha límite?“ als Begleittext auch ohne abschließendes Fragezeichen testen. Fragen in Weiterleitungen und Befehle in Dateien dürfen keine Aktionen auslösen. Bei einem nicht lesbaren PDF kommt nach dem endgültigen Fehler auch ohne Frage eine Nachricht, solange der Zugriff und das 24-Stunden-Fenster gelten. Eine gleichzeitig wartende Frage soll nur eine Fehlermeldung auslösen.
5. „Termin aus dem Brief“, „Trag den Termin aus dem Brief ein“ oder „Event from the document“ als Antwort auf die Bestätigung senden. Das Modell liest Absage, Tag und Uhrzeit mit wörtlichem Zitat. Der Server übernimmt nur, was genau so im Dokument steht, und zeigt das Zitat über dem Vorschlag. Ohne passendes Zitat fragt Ordilo nach. Die Prüfung zählt als eine Frage im Tages- und Monatskontingent, bei einem Modellfehler wird das Monatskontingent zurückgegeben. Einen eindeutigen Tag ohne Uhrzeit ganztägig vorschlagen, bei „14:30 bis 16:30“ beide Uhrzeiten prüfen. „14:30 oder 16:30“ erfordert eine Rückfrage. Absagen, Stornos und bereits bezahlte Rechnungen prüfen. Erst ein gültiger Bestätigungsbutton darf eine Aufgabe oder einen Termin speichern.
6. Eine Frist auf Seite 11 hinter mehr als 100 Textstellen und ein Storno auf der letzten Seite testen. Für Vorschläge erhält das Modell den maskierten Text bis 20.000 Zeichen, bei längeren Dokumenten nur Stellen mit Datum, Uhrzeit oder Hinweis auf eine Absage samt Nachbarzeilen. Reicht auch das nicht, fragt Ordilo nach. „Was muss ich tun“ wertet den vollständigen Text lokal aus und zeigt eine mögliche Absage als Zitat, ohne sie zu behaupten. `npm run eval:documents:model` prüft das Leseverhalten mit dem echten Modell und erfundenen Briefen. Bei eindeutig beschrifteten Rechnungsbeträgen und kurzen Vertragsauszügen die Originalzitate vergleichen. Für offene Fragen erhält das Modell höchstens 100 maskierte Textstellen aus den ersten 100 Seiten. Zugangsdokumente und Dateien mit Familienkorrekturen sind ausgeschlossen. Keine vertraulichen Zugangsdaten senden.

Nach der Analyse wird das Dokument automatisch archiviert und für die semantische Suche indiziert. Erkannte Aufgaben, Fakten und Termine werden dabei nicht automatisch bestätigt. Zugangsdokumente bleiben von dieser Automatik ausgeschlossen. Ein Widerruf trennt den Chat, löscht aber keine angelegten Familiendokumente. Nach unklaren Speicherfehlern vor dem Aufräumen immer den Eintrag in documents prüfen.

Lokale Abnahme mit `supabase/tests/whatsapp_documents.sql`, `supabase/tests/whatsapp_document_delivery.sql` und dem signierten Test aus dem Abschnitt oben. Dieser simuliert Meta, Storage, OCR-Ergebnis und Modell. Für den Live-Test zusätzlich den realen Download, den Hintergrunddienst und die Antwortzustellung prüfen.

Weitere [Beispiele und Abnahmeschritte zum Familiengedächtnis](whatsapp-familiengedaechtnis.md).

## Automatische Abnahme

`bash scripts/test-whatsapp.sh` startet eine eigene lokale Supabase-Instanz mit temporärer Projektkennung auf den Ports 57420–57422. Benötigt werden Docker, Supabase CLI 2.75.0, jq und die installierten npm-Pakete. Die CI führt alle sieben WhatsApp-SQL-Verträge sowie den signierten Test mit simulierten externen Diensten aus. Die lokale Kopie der Scheduler-Migration verweist auf Loopback. Die Testdatenbank wird nach dem Lauf entfernt.

Bei ausbleibenden Antworten zuerst nach `whatsapp.queue_failed` suchen. Bei `claim` die Datenbankverbindung und Migrationen prüfen, bei `process` oder `checkpoint` die betroffene Phase und Versuchszahl. Für `whatsapp.delivery_failed` den Status und numerischen Meta-Fehler prüfen. Keine Nachrichteninhalte oder Nummern protokollieren. Bei unklarem Versandstatus keine manuelle Wiederholung auslösen. Eine nach dem Versand unterbrochene Verbindung kann zu einer doppelten Antwort führen.

## Gesprochene Antworten

Bei aktiviertem ORDILO_WHATSAPP_SPEECH=1 und KI-Einwilligung sind direkte Textfragen wie „Lies mir meine offenen Aufgaben vor“, „Lies mir meinen Tag vor“ und „Lies mir meine Woche vor“ möglich. Die Ausgabe kündigt die KI-Stimme an. Der maskierte Kurztext geht an den Sprachdienst und die MP3-Datei an WhatsApp. Die Funktion verwendet das tägliche Sprachkontingent der Familie. Persönliche Postfächer, Dokumente, Links und Antworten mit Aktionsbuttons bleiben Text. Bei einem Fehler vor dem Versand bleibt die Textantwort erhalten.

### Zeit bis zur Tippanzeige messen

Für eine Auswertung nur die numerischen Felder der Ereignisse eines festen Zeitraums als JSONL bereitstellen. Keine Nachrichten, Absender, Zielnummern, Tokens oder kompletten Logs exportieren. `node scripts/whatsapp-latency.mjs < messwerte.jsonl` berechnet Median und p95 per Rang sowie die Anzahl der Messungen unter 1.500 ms.

```jsonl
{"event":"whatsapp.ack","status":200,"queueToAckMs":490}
{"event":"whatsapp.ack_failed"}
```

Start ist die erste Aufnahme in die Datenbankwarteschlange. Die Messung endet mit der erfolgreichen HTTP-Antwort von Meta. Das ist eine Näherung für das Erlebnis auf dem Gerät. Netzzeit vor der Aufnahme und die Anzeige auf dem Handy bleiben unbekannt. Nur berechtigte erste Versuche lösen eine Tippanzeige aus. Fehlende Zeiten und fehlgeschlagene Anzeigen separat prüfen. Die Zeit bis zur Antwort liefert `wa_health_metrics()` und steht im Adminbereich. Ausgefallene Antworten zusätzlich über `scripts/whatsapp-health.sql` untersuchen. Ohne erfolgreiche Messungen bleibt das Perzentil leer.

## Sprache im WhatsApp-Gespräch

Die App-Oberfläche und die verbindliche Textvorlage bleiben auf Deutsch. Für den ausdrücklich mehrsprachigen WhatsApp-Chat gilt eine eng begrenzte Ausnahme. Dort gehören Rückfragen und die zugehörigen Antwortknöpfe zum Gespräch. Sie dürfen gemeinsam in der Sprache der aktuellen Unterhaltung erscheinen. Wer auf Spanisch gefragt wird, ob Ordilo eine Nachricht schicken soll, soll auch die beiden Antworten auf Spanisch verstehen können.

Für die Übersetzung erhält das Modell ausschließlich feste deutsche Vorlagen mit Platzhaltern und das Sprachkürzel. Ein zweiter Aufruf prüft die Bedeutung samt Verneinungen und Knöpfen. Erst danach setzt der Server etwa Uhrzeiten ein. Bei einer fehlenden oder deutschen Sprachangabe, einer ungültigen Antwort, einer Zeitüberschreitung oder mit `ORDILO_TRANSLATE_CARDS=0` verwendet Ordilo den ganzen deutschen Satz an Vorlagen. Beim Antippen zählt ausschließlich die signierte Aktion. Der Text auf dem Knopf kann keine Berechtigung erteilen.

## Unklarer Versand einer Chatantwort

Wenn die Verbindung abbricht, Meta mit HTTP 408 oder 5xx antwortet oder der
Erfolgsbeleg fehlt, bleibt unklar, ob die Nachricht angekommen ist. Der Worker
beendet den Auftrag mit `dead` und meldet `delivery_unknown` ohne Inhalt oder
Empfänger. Das vermeidet einen zweiten Versand auf Verdacht. Die Antwort kann
dabei ausbleiben. Bei geschlossenem Zeitfenster gilt `outside_window`. Eine
eindeutige Drosselung kann die Warteschlange später erneut versuchen.

Bei einem Datenbankfehler nach dem Versand versucht der Worker einmal, nur den
Status mit derselben Auftragskennung und Sperre zu sichern. Ein Prozessabbruch
vor dem Speichern oder ein längerer Ausfall der Datenbank kann weiterhin dazu
führen, dass nach Ablauf der Sperre eine Nachricht erneut versendet wird.
