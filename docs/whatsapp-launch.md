# WhatsApp für Ordilo starten

## Vor dem Öffnen

1. In [Meta Business](https://business.facebook.com/settings/) das richtige Unternehmenskonto und die WhatsApp Business Account ID prüfen. In [WhatsApp Manager](https://business.facebook.com/wa/manage/home/) eine registrierte Produktionsnummer mit Anzeigenamen Ordilo, Zahlungsart und ausreichendem Sendelimit prüfen. Offene Verifizierungsaufforderungen bearbeiten. Eine Meta-Testnummer reicht nur für freigegebene Testempfänger.
2. In [Meta for Developers](https://developers.facebook.com/apps/) die zugehörige App, den Live-Status und den Zugriff des Systemnutzers auf das WhatsApp-Konto prüfen. Der Token braucht für den Versand `whatsapp_business_messaging`. Die Nummernabfrage im Adminbereich benötigt Lesezugriff über `whatsapp_business_management`. Den Token nur in der geschützten Serverkonfiguration hinterlegen.
3. Die App für das richtige WhatsApp-Konto abonnieren. Callback `https://ordilo.de/api/whatsapp/webhook`, Feld `messages`. Bei bereits verifiziertem Webhook nichts zurücksetzen. Für eine neue Verifizierung muss das Verify-Token auf beiden Seiten übereinstimmen. Vor einem Nummernwechsel ausstehende Aufträge abarbeiten, geplante Sendungen abschalten und Pilotverbindungen trennen. Die Nummern-ID bestimmt, wie Ordilo Absender wiedererkennt. Nummern-ID und internationale Nummer ohne Plus in Vercel anpassen, danach neu verknüpfen, Freigaben und Briefings erneuern. Den Datenschlüssel beibehalten.
4. [Ordilo Admin](https://ordilo.de/admin?tab=whatsapp) zeigt Konfigurationshinweise und vergleicht die Nummer. Ein Lesefehler allein beweist keinen Versandfehler. Mit `supabase db query --linked -f scripts/whatsapp-health.sql` nach Prüfung des Zielprojekts Cron-Läufe und Zähler prüfen. Ein erfolgreicher Cron-Aufruf belegt keine HTTP-Zustellung.
5. Mit zwei getrennten Testfamilien und synthetischen Daten die [Geräteabnahme](whatsapp-pilot-release.md) durchführen. Unter anderem Nummer bestätigen, Zugriff im Chat prüfen, Sprache, Dokument, Abbruch, Doppelklick, private Notiz, Familientrennung und Stopp testen. Nach Neuverknüpfung muss der alte Button wirkungslos bleiben. Keine personenbezogenen Daten ins Testprotokoll übernehmen.

## Nachrichtenvorlagen

In [WhatsApp Manager](https://business.facebook.com/wa/manage/message-templates/) je eine deutsche Vorlage mit Sprache `de` anlegen. Als Kategorie Utility für ausdrücklich bestellte Updates zur Prüfung einreichen. Meta entscheidet über Kategorie und Genehmigung. Nur Nachrichtentext mit genau einer Positionsvariable, ohne Kopfzeile, Medien oder Buttons. Die Beispiele sind fiktiv.

| Name und Vercel-Variable | Nachrichtentext | Beispiel für {{1}} |
| --- | --- | --- |
| `ordilo_morning_briefing` · `WHATSAPP_TEMPLATE_BRIEFING` | Hier ist dein bestellter Tagesüberblick von Ordilo. {{1}} Mit „Morgenbriefing aus“ bestellst du ihn ab. | Heute stehen zwei Termine an. |
| `ordilo_weekly_briefing` · `WHATSAPP_TEMPLATE_WEEKLY` | Hier ist dein bestellter Wochenüberblick von Ordilo. {{1}} Mit „Wochenbriefing aus“ bestellst du ihn ab. | Diese Woche sind drei Aufgaben fällig. |
| `ordilo_family_nudge` · `WHATSAPP_TEMPLATE_NUDGE` | Du hast Hinweise zu euren Aufgaben und Terminen bei Ordilo aktiviert. {{1}} Mit „Hinweise aus“ schaltest du sie ab. | Zwei Termine überschneiden sich um 15 Uhr. |

Erst nach Freigabe die genehmigten Namen in Vercel Production setzen und neu deployen. Die Sprache ist standardmäßig `de`. Der Worker sendet bis zu 360 Zeichen Zusammenfassung. Jede Vorlage mit aktiver Bestellung nach mehr als 24 Stunden ohne eingehende Nachricht am Gerät prüfen, einschließlich Abmeldung. Ohne passende Vorlage versucht Ordilo einen App-Push, der ein registriertes Gerät voraussetzt. Normale Antworten auf eingehende Nachrichten brauchen keine dieser drei Vorlagen.

## Zugriff und Stopp

- Die WhatsApp-Grundkonfiguration aktiviert die Verknüpfung. Die Agentenfilter begrenzen den Assistenten, nicht die Verknüpfung oder alle Basisbefehle. Web und iOS verwenden eine gemeinsame Lesefreigabe. Mit KI-Einwilligung kann diese auch Familienprofile, automatisches Merken, Archiv und Termine umfassen. Bestehende Nutzer vor einer Erweiterung informieren und Freigabe erneuern. Die aktualisierte iOS-Version vor Öffnung verteilen.
- Ohne `ORDILO_AGENT_WHATSAPP_BINDINGS` und `ORDILO_WHATSAPP_PILOT_RECIPIENT` entfällt die jeweilige Einschränkung. Entfernen öffnet den Zugang. Für einen begrenzten Test konkrete Verbindungs-IDs und ggf. eine Testnummer setzen. Auch Kalender, Familienprofile, Lernen, Archiv und wiederkehrende Nachrichten sind ohne ihre jeweiligen Filter standardmäßig aktiv. `ORDILO_AGENT_ARCHIVE_IDS` leer bedeutet keine Einschränkung auf einzelne Dokumente.
- Nach erfolgreicher Abnahme Zielgruppe und Länder gemäß [Meta-Bedingungen](https://www.whatsapp.com/legal/business-solution-terms/) prüfen. Pilotfilter nur für den vereinbarten Umfang ändern und neu deployen. Nach dem Wechsel Freigaben, Zustellung und Fehlerzähler erneut prüfen.
- Bei Fehlern Verbindung trennen. Gesprächsagent mit `ORDILO_AGENT_LOOP=0`, wiederkehrende Nachrichten mit `ORDILO_AGENT_PROACTIVE_BINDING=0` und Hintergrundlernen mit `ORDILO_AGENT_LEARNING_BINDING=0` abschalten und neu deployen. Das stoppt nicht alle Basisbefehle. Für einen vollständigen Kanalstopp die WhatsApp-Konfiguration deaktivieren, etwa durch Entfernen der Nummern-ID mit anschließendem Deployment. Den Datenschlüssel nie löschen. Bereits an Meta übergebene Nachrichten lassen sich nicht zurückholen.
