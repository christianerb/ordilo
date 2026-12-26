# Familienalltag in WhatsApp

Ordilo hält beide Eltern auf demselben Stand und kennt eure freigegebenen Unterlagen.

## Einrichtung und Grenzen

- Im verbundenen Einzelchat mit KI-Einwilligung können Erwachsene in eigenen Worten nach Einkauf und Mahlzeiten fragen. „Milch ist alle“ ergänzt die gemeinsame Liste. Für Änderungen braucht der Chat zusätzlich die Schreibfreigabe. Frühere Kurzbefehle und die Schaltflächen bleiben verfügbar.
- „Frag Ben, ob er Freitag Mia abholt“ legt eine Anfrage für genau ein verknüpftes Familienmitglied an. Die Bitte ist keine Zusage. Sie ändert keine Termine. Anfragen bleiben 14 Tage sichtbar. Freigaben, Familienzuordnung und aktueller Stand werden erneut geprüft.
- Für direkte Meldungen schaltet jede Person ihre Familienhinweise selbst ein. Innerhalb des offenen WhatsApp-Zeitfensters kann sie außerhalb ihrer Ruhezeit per „Ja, mache ich“ oder „Geht nicht“ antworten. Außerhalb des Fensters kann eine genehmigte, parameterlose Vorlage über WHATSAPP_TEMPLATE_FAMILY_REQUEST zum Öffnen der Anfragen einladen. Die Vorlage enthält keine Namen und keinen Anfragetext. Ohne passende Freigabe oder bei einem Zustellfehler bleiben Anfragen im Chat abrufbar. Nach dem Speichern gibt es einen Zustellversuch ohne automatische Wiederholung bei unklarem Ausgang.
- „Mia ist krank“ bietet eine Abmeldung für einen Tag an. Ordilo braucht einen eindeutigen Namen im Familienprofil und genau einen bestätigten Kontakt mit Rolle „Kita“, „Kindergarten“ oder „Kindertagesstätte“ und E-Mail-Adresse. Adresse und Text werden lokal bestimmt. Die Vorschau nennt keine Diagnose. Nur „E-Mail senden“ unter der aktuellen Vorschau gibt den Versand innerhalb von zehn Minuten frei. Der Maildienst benötigt RESEND_API_KEY und DIGEST_FROM_EMAIL mit verifizierter Absenderdomain. Ohne Konfiguration bleibt der Text zum Kopieren. Die Annahme durch den Maildienst ist kein Zustellnachweis.

## Abnahme

1. Vor dem Rollout den Migrationsworkflow für den Integrationszweig mit dry_run=true prüfen. 0135 bis 0144 betreffen Ablage, Suche, persönliche Quellen und Verlauf. 0145 bis 0148 ergänzen die verschlüsselte Familienwoche, Gastlinks und Rechteprüfung.
2. npm run eval:agent prüft signierte Webhooks und die Datenbank mit simulierten Anbietern. Mit einem separaten Testschlüssel prüft ORDILO_HOUSEHOLD_MODEL=1 npm test -- src/lib/agent/__tests__/model-benchmark.test.ts die Werkzeugwahl bei 30 synthetischen Nachrichten. Dabei werden keine Aktionen ausgelöst.
3. Mit zwei freigegebenen Testkonten und einem eigenen Testpostfach die komplette Kette prüfen. Einkauf auf beiden Geräten vergleichen, Anfrage annehmen und ablehnen, die alte Antwort erneut antippen, Ruhezeit und Widerruf prüfen. Kita-Entwurf verwerfen, Kontakt ändern und einen neuen Entwurf einmal freigeben. Posteingang und Empfängeradresse kontrollieren.
4. Erst mit Einwilligung beider Erwachsenen zehn Familien vier Wochen lang begleiten. Pro Familie und Woche nur festhalten, ob beide selbst geschrieben haben und ob eine Anfrage beantwortet wurde. Keine Inhalte, Rufnummern, Namen oder Dokumente im Repository ablegen. Am Ende die Zahl der Familien mit zwei aktiven Erwachsenen in Woche vier von allen zehn ausweisen. Ausstiege und fehlende Messungen gesondert nennen.
