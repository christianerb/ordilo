# Ordilo in WhatsApp ausprobieren

## Vom ersten Foto bis zum Wiederfinden

Die Nummer im Einzelchat mit der richtigen Familie verbinden, Leserechte erteilen und in Ordilo die KI-Verarbeitung freigeben. Die folgenden Beispiele setzen einen aktiven Familienassistenten voraus. Nur Testdaten verwenden.

| Was du schickst | Was passieren soll |
| --- | --- |
| Ein Foto oder PDF mit einem Elternbrief | Eine Eingangsbestätigung ohne Rückfrage zur Ablage. Nach dem Einlesen meldet sich Ordilo von selbst und sagt, worum es geht. Bei einem eindeutigen Termin fragt es mit einem Knopf, ob es ihn eintragen soll. Das Dokument landet im Familienposteingang. |
| Dasselbe mit der eigenen Bildunterschrift „Was muss ich mitbringen?“ | Während der Verarbeitung merkt sich Ordilo die Frage verschlüsselt. Danach nennt es eine belegbare Textstelle, sofern vorhanden. |
| Eine Datei mit „Nicht speichern“ oder „Privat:“ am Anfang der Bildunterschrift | Ordilo lädt das Medium nicht herunter. Das gilt auch bei Weiterleitungen. Eine weitergeleitete Frage löst keine Aktion aus. |
| „Suche in meinen Dateien nach Schulfahrt“ | Suche nach Wortlaut und bei Bedarf nach Bedeutung in den eigenen WhatsApp-Uploads dieser Verbindung. Ein Treffer liefert den Link zur geschützten Ordilo-Ansicht und das Ablagedatum. |
| „Hast du noch den Mietvertrag von 2019?“ | Das Jahr kann im Titel, im Dokument oder im Ablagedatum vorkommen. „Den ich dir 2019 geschickt habe“ bezieht sich nur auf das Ablagedatum. |
| „Nein, die von 2021“ oder „Nächster Treffer“ | Letzte Suche im eigenen Gespräch verändern oder weiterblättern. Nach 20 Treffern die Anfrage eingrenzen. Eine frische Suche greift wieder auf den ganzen Bestand zu. |
| Eine Antwort auf den alten Upload oder die Eingangsbestätigung mit „Bis wann muss ich kündigen?“ | Die noch freigegebene Quelle prüfen. Eine berechnete Frist ist eine Schätzung. Ordilo kündigt nichts. |
| „Haben wir noch die Rechnung von 2019?“ oder „Suche im Archiv nach Schulveranstaltung“ | Nur freigegebene Dokumente des gemeinsamen Familienarchivs durchsuchen. Vor dem Versand werden das Zitat und die Berechtigung erneut geprüft. |

PDF, JPEG und PNG bis 4 MB sind unterstützt. Eine gelungene Analyse gibt das Quelldokument automatisch zur Indexierung frei. Erkannte Aufgaben, Termine und Fakten werden separat behandelt. Geheimnisse und als Zugangsdaten erkannte Dateien sind von der automatischen Indexierung ausgeschlossen. Keine Zugangsdaten in den Chat schicken.

**Die gespeicherte Quelle hat keine Altersgrenze für die Suche.** Die zeitliche Begrenzung der WhatsApp-Zustellung und kurzlebige Antwortbezüge bestimmen nicht die Suchdauer. Eine getrennte Verbindung verliert ihre Zuordnung zu den eigenen Uploads. Die Familie behält die Dokumente in Ordilo, bis sie diese dort löscht. Früher eingegangene Dateien ohne verbliebenen Versandbeleg werden keiner Nummer nachträglich zugeordnet. Bereits archivierte Quellen lassen sich über die freigegebene Familiensuche finden. Nach manuellen Korrekturen die Familiensuche verwenden.

## Weitere Beispiele

| Nachricht | Ergebnis |
| --- | --- |
| „Ich warte noch auf die Erstattung von der Kita“ | Privater Vorgang. Mit aktivem Morgenbriefing erscheint nach sieben Tagen ein neutraler Hinweis. |
| „Die Erstattung ist da“ | Einen eindeutig zugeordneten Wartevorgang beenden. Bei mehreren passenden Vorgängen fragt Ordilo nach. |
| „Übernimm für mich den Sommerurlaub in Südtirol“ | Privater Plan mit Schritten für bekannte Themen. „Wie weit bist du mit dem Sommerurlaub?“ zeigt den Stand. „Bei Südtirol ist Schritt 1 fertig“ hakt einen Schritt ab. |
| „Autonomie 2“ | Für private Aufträge gibt es vier Stufen. 1 pausiert neue Aufträge und Rückfragen. 2 schlägt Schritte vor. 3 bereitet einen privaten Entwurf vor. 4 legt ausdrücklich übergebene Aufträge an und fragt im aktivierten Morgenbriefing nach. Die Stufen ändern die Dokumentablage nicht. |
| „Was habe ich vergessen?“ | Fällige Aufgaben und offene persönliche Vorgänge prüfen. |
| „Hilfe Gedächtnis“, „Hilfe Dateien“ oder „Hilfe Aufträge“ | Passende Beispiele direkt im Chat. „Meine Freigaben“ zeigt die Berechtigungen. |
| „Aktionsverlauf“ | Bis zu zehn protokollierte Rückmeldungen aus 90 Tagen. Der Verlauf enthält keine vollständigen Chattexte. |
| „Lies mir meinen Tag vor“ | Mit aktivierter Sprachausgabe eine synthetische Antwort. Bei Ausfall bleibt die Textantwort. |

## Für die technische Abnahme

1. Migrationen 0135 bis 0144 in Reihenfolge auf einer frischen Testinstanz und auf einem Stand vor 0135 prüfen. Die normalen Hintergrundjobs für OCR, Analyse und Indexierung müssen laufen. [WhatsApp einrichten](whatsapp.md) und [Pilot prüfen](whatsapp-agent-pilot.md).
2. In einer isolierten lokalen Supabase-Instanz mit leerer Jobwarteschlange den signierten Test aus der CI ausführen. Er simuliert die Dienstanbieter und den Objektspeicher. Er führt die regulären Ordilo-Jobs aus und prüft die Suche auch nach Entfernen des ursprünglichen Chatjobs. Die SQL-Tests prüfen zusätzliche Familien, geänderte Rechte und veraltete Auszüge.
3. Vor einer produktiven Freigabe den echten Medienweg mit einem unkritischen Testdokument, der echten OCR und der App-Suche separat abnehmen. In einer zweiten Familie darf derselbe Suchbegriff keine fremden Daten liefern. Dann Einwilligung widerrufen und erneut testen.
4. Die [privaten Mail- und Kalenderquellen](whatsapp-personal-sources.md), [Wetter und Fahrzeiten](whatsapp-places.md) sowie die [Webwache](whatsapp-web-monitor.md) separat konfigurieren und abnehmen. Für Sprachausgabe gilt `ORDILO_WHATSAPP_SPEECH=1`. Das iPhone benötigt einen neuen App-Build. Vor Veröffentlichung die aktualisierten Datenschutzhinweise prüfen.

Die automatischen Tests belegen das Verhalten mit kontrollierten Beispielen. Die Erkennungsqualität bei verwackelten Fotos, der tatsächliche Betrieb der Provider und die Zustellung an echte Telefonnummern müssen separat geprüft werden.
