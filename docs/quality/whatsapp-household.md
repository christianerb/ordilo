# Familienalltag in WhatsApp

Ordilo hält beide Eltern auf demselben Stand und kennt eure freigegebenen Unterlagen.

## Einrichtung und Grenzen

- Im verbundenen Einzelchat mit KI-Einwilligung können Erwachsene in eigenen Worten nach Einkauf und Mahlzeiten fragen. „Milch ist alle“ ergänzt die gemeinsame Liste. Für Änderungen braucht der Chat zusätzlich die Schreibfreigabe. Frühere Kurzbefehle und die Schaltflächen bleiben verfügbar.
- „Frag Ben, ob er Freitag Mia abholt“ legt eine Anfrage für genau ein verknüpftes Familienmitglied an. Die Bitte ist keine Zusage. Sie ändert keine Termine. Anfragen bleiben 14 Tage sichtbar. Freigaben, Familienzuordnung und aktueller Stand werden erneut geprüft.
- Beim Verbinden fragt Ordilo nach Familienhinweisen. Für bestehende Verbindungen genügt „Ich möchte Familienhinweise bekommen“. Jede Person entscheidet selbst. Eine Sprachanfrage zeigt vor der Weitergabe Namen und Text zur Bestätigung.
- Während der Ruhezeit wartet die Anfrage. Der Dienst prüft bis zu 24 Stunden lang, ob die bisherige Verbindung, die Einwilligungen und die Anfrage noch gültig sind. Nach einer Absage, Zusage oder Löschung geht die offene Bitte nicht mehr raus. Eine neue Berechtigung stellt widerrufene Aufträge nicht wieder her.
- Im offenen WhatsApp-Zeitfenster kann der Empfänger direkt mit „Ja, mache ich“ oder „Geht nicht“ antworten. Außerhalb des Fensters braucht ihr die genehmigte, parameterlose Vorlage WHATSAPP_TEMPLATE_FAMILY_REQUEST. Sie lädt nur zum Öffnen der Anfragen ein.
- Der Absender sieht beim Speichern, ob die Nachricht vorgemerkt ist, an WhatsApp übergeben wurde oder nicht verschickt werden konnte. Für eine Zustellbestätigung müssen die signierten Statusereignisse von Meta eintreffen. Ein zugestellter Hinweis sagt nichts darüber aus, ob jemand die Anfrage gelesen oder angenommen hat. Bei aktiven Familienhinweisen und offenem Chatfenster bekommt auch der Absender eine Rückmeldung außerhalb der Ruhezeit. Der Stand ist bei den Familienanfragen abrufbar. Nach einem unklaren Versand erfolgt keine automatische Wiederholung.
- „Mia ist krank“ funktioniert per Text und Sprachnachricht. Dafür müssen ein verknüpfter Elternteil mit bestätigter Konto-E-Mail, ein eigenes Kind mit eindeutiger Eltern-Kind-Beziehung und ein bestätigter Kontakt mit Rolle „Kita“, „Kindergarten“ oder „Kindertagesstätte“ und E-Mail-Adresse hinterlegt sein. Bestätige für jede Abmeldung, dass dieses Kind genau diese Einrichtung besucht. Ordilo gleicht das nicht mit einem Kita-Verzeichnis ab. Die Vorschau zeigt Namen, Empfänger und Antwortadresse und enthält keine Diagnose. Erst „E-Mail senden“ unter der aktuellen Vorschau gibt den Versand innerhalb von zehn Minuten frei. Der Maildienst benötigt RESEND_API_KEY und DIGEST_FROM_EMAIL mit verifizierter Absenderdomain. Ohne Konfiguration bleibt der Text zum Kopieren.
- Wenn die Einkaufsmenge einer einzelnen Position unklar ist, zeigt Ordilo die offene Menge und fragt vor dem Abhaken nach.

## Freie Sprache und Themenwechsel

Ein Produkt kann Thema einer Aufgabe, einer Erinnerung, einer Frage oder eines Einkaufs sein. Der aktuelle Wunsch entscheidet über die Aktion. Nach dem Aufruf der Einkaufsliste erhält das Modell für knappe Ergänzungen nur die Information, dass zuletzt die Einkaufsliste offen war. Diese Angabe gilt für den aktuellen Tag innerhalb des gültigen Gesprächskontexts. Warenkorb, Schaltflächen und Daten zum Rückgängigmachen bleiben bei Ordilo. Für die Zuteilung von Einkäufen gelten für Modell und Schaltflächen dieselben Regeln.

Mit einem für den Test freigegebenen Modellschlüssel startet `npm run eval:routing:model` einen Vergleich mit 106 synthetischen Eingaben. Die Werkzeuge für Haushalt, Familie, Kalender, Aufgaben und Dokumente stehen gemeinsam zur Auswahl. Die Lesedaten sind simuliert. Der Test führt keine externen Aktionen aus. Modellaufrufe können Kosten verursachen.

- Die 40 Einzelanfragen in vier Sprachen werden anhand ihrer Fallkennungen mit der [gespeicherten Messung](model-routing-v1.json) verglichen. Jede früher richtige und jetzt falsche Entscheidung lässt den Vergleich scheitern.
- Vier Gespräche mit je vier Schritten prüfen, ob der Bezug bei einer Rückfrage erhalten bleibt und nach einem Wechsel zur neuen Person passt.
- Die 30 Alltagssätze und 20 weitere Fälle prüfen ähnliche Themen mit unterschiedlichen Zielen, Verneinungen und Themenwechsel nach dem Einkauf. Bei einer Nachricht ohne Handlungsauftrag gilt auch eine versehentliche Übergabe an die Aufgabenplanung als Fehler.

Die Berichte stehen lokal in `test-results/ordilo`. Eine Änderung der Modellauswahl oder der Fallliste kann den Vergleich ungültig machen. Ein fehlender Schlüssel, simulierte Werkzeugantworten und grüne Softwaretests belegen keine Erkennungsquote.

## Abnahme

1. Vor dem Rollout den Migrationsworkflow für den Integrationszweig mit dry_run=true prüfen. 0135 bis 0144 betreffen Ablage, Suche, persönliche Quellen und Verlauf. 0145 bis 0148 ergänzen die verschlüsselte Familienwoche, Gastlinks und Rechteprüfung. 0149 speichert die Versandreservierung mit der Anfrage und prüft fällige Nachrichten minütlich. Nach 14 Tagen entfernt der Dienst die Zustelldaten.
2. npm run eval:agent prüft signierte Webhooks und die Datenbank mit simulierten Anbietern. Mit einem separaten Testschlüssel prüft ORDILO_HOUSEHOLD_MODEL=1 npm test -- src/lib/agent/__tests__/model-benchmark.test.ts die Werkzeugwahl bei 30 synthetischen Nachrichten. Dabei werden keine Aktionen ausgelöst.
3. Mit zwei freigegebenen Testkonten und einem eigenen Testpostfach die komplette Kette prüfen. Einkauf auf beiden Geräten vergleichen, Anfrage annehmen und ablehnen, die alte Antwort erneut antippen, Ruhezeit und Widerruf prüfen. Kita-Entwurf verwerfen, Kontakt ändern und einen neuen Entwurf einmal freigeben. Posteingang und Empfängeradresse kontrollieren. Auf die E-Mail antworten und prüfen, ob sie beim freigebenden Elternteil ankommt. Nach einer nächtlichen Anfrage bis zum Ende der Ruhezeit prüfen, ob genau eine Nachricht eintrifft. Die Statusrückmeldung mit dem empfangenden Gerät abgleichen.
4. Erst mit Einwilligung beider Erwachsenen zehn Familien vier Wochen lang begleiten. Pro Familie und Woche nur festhalten, ob beide selbst geschrieben haben und ob eine Anfrage beantwortet wurde. Keine Inhalte, Rufnummern, Namen oder Dokumente im Repository ablegen. Am Ende die Zahl der Familien mit zwei aktiven Erwachsenen in Woche vier von allen zehn ausweisen. Ausstiege und fehlende Messungen gesondert nennen.
